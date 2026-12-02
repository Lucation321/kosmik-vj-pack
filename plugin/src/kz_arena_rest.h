// Reads which clips play from Arena's web server (Preferences > Webserver, default port 8080, loopback only) on a
// background thread: one layer every 250 ms. Used by the Kosmik Router's autopilot; without the web server it only
// loses clip changes and the "somebody launched a clip" detection. Include after the socket headers (kz_socket).
#pragma once
#include <array>
#include <chrono>
#include <condition_variable>
#include <cstdlib>
#include <cstring>
#include <mutex>
#include <string>
#include <thread>

namespace kz
{
class ArenaRest
{
public:
	using Clock                = std::chrono::steady_clock;
	static constexpr int Layers = 8;
	struct Layer
	{
		unsigned playing = 0;// bit c = column c + 1 is connected
		unsigned filled  = 0;// bit c = column c + 1 is not empty
		unsigned serial  = 0;// changes with every read; 0 = never read
		Clock::time_point when = {};
	};

	~ArenaRest() { Stop(); }
	void Start()
	{
		if( worker.joinable() )
			return;
		stop   = false;
		worker = std::thread( [ this ] { Run(); } );
	}
	void Stop()
	{
		{
			std::lock_guard< std::mutex > l( m );
			stop = true;
		}
		cv.notify_all();
		if( worker.joinable() )
			worker.join();
	}
	Layer Get( int layer )// 1-based
	{
		std::lock_guard< std::mutex > l( m );
		return state[ layer - 1 ];
	}

private:
	void Run()
	{
		for( int i = 0;; i = ( i + 1 ) % Layers )
		{
			std::string body;
			const bool ok = HttpGet( "/api/v1/composition/layers/" + std::to_string( i + 1 ), body );
			std::unique_lock< std::mutex > l( m );
			if( ok )
				Parse( body, state[ i ] );
			if( cv.wait_for( l, std::chrono::milliseconds( ok ? 250 : 1000 ), [ this ] { return stop; } ) )
				return;
		}
	}
	// The clips come in column order, each with "connected":{"value":"Empty" | "Disconnected" | "Connected" | ...}.
	static void Parse( const std::string& b, Layer& out )
	{
		unsigned playing = 0, filled = 0;
		size_t pos = 0;
		for( int c = 0; c < 32; ++c )
		{
			pos = b.find( "\"connected\":{", pos );
			if( pos == std::string::npos )
				break;
			const size_t end = b.find( '}', pos );
			const size_t v   = b.find( "\"value\":\"", pos );
			if( end == std::string::npos || v == std::string::npos || v > end )
				break;
			const size_t s        = v + 9;
			const std::string val = b.substr( s, b.find( '"', s ) - s );
			if( val != "Empty" )
				filled |= 1u << c;
			if( val.rfind( "Connected", 0 ) == 0 )
				playing |= 1u << c;
			pos = end;
		}
		out.playing = playing;
		out.filled  = filled;
		out.when    = Clock::now();
		++out.serial;
	}
	bool HttpGet( const std::string& path, std::string& body )
	{
		kz_socket s = socket( AF_INET, SOCK_STREAM, 0 );
#ifdef _WIN32
		if( s == INVALID_SOCKET )
			return false;
		DWORD tv = 500;
#else
		if( s < 0 )
			return false;
		timeval tv = { 0, 500000 };
#ifdef SO_NOSIGPIPE
		int one = 1;
		setsockopt( s, SOL_SOCKET, SO_NOSIGPIPE, &one, sizeof( one ) );
#endif
#endif
		setsockopt( s, SOL_SOCKET, SO_RCVTIMEO, (const char*)&tv, sizeof( tv ) );
		setsockopt( s, SOL_SOCKET, SO_SNDTIMEO, (const char*)&tv, sizeof( tv ) );
		sockaddr_in a;
		std::memset( &a, 0, sizeof( a ) );
		a.sin_family      = AF_INET;
		a.sin_port        = htons( 8080 );
		a.sin_addr.s_addr = htonl( INADDR_LOOPBACK );
		std::string r;
		size_t head = std::string::npos, want = 0;
		if( connect( s, (const sockaddr*)&a, sizeof( a ) ) == 0 )
		{
			const std::string q = "GET " + path + " HTTP/1.0\r\nHost: 127.0.0.1\r\n\r\n";
			send( s, q.data(), (int)q.size(), 0 );
			const auto until = Clock::now() + std::chrono::milliseconds( 800 );
			char buf[ 16384 ];
			while( Clock::now() < until && r.size() < ( 8u << 20 ) )
			{
				const int n = (int)recv( s, buf, sizeof( buf ), 0 );
				if( n <= 0 )
					break;
				r.append( buf, (size_t)n );
				if( head == std::string::npos && ( head = r.find( "\r\n\r\n" ) ) != std::string::npos )
				{
					const size_t cl = r.find( "Content-Length: " );
					if( cl != std::string::npos && cl < head )
						want = head + 4 + (size_t)std::strtoul( r.c_str() + cl + 16, nullptr, 10 );
				}
				if( want && r.size() >= want )
					break;
			}
		}
#ifdef _WIN32
		closesocket( s );
#else
		close( s );
#endif
		if( head == std::string::npos || r.find( " 200" ) > 16 || ( want && r.size() < want ) )
			return false;
		body = r.substr( head + 4 );
		return true;
	}

	std::array< Layer, Layers > state;
	std::mutex m;
	std::condition_variable cv;
	bool stop = false;
	std::thread worker;
};
}// namespace kz

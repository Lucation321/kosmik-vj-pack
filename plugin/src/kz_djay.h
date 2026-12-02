// Listens to djay Pro 6's OSC output (djay: Settings > Advanced > Enable OSC, port 7010): which song plays, where in the
// bar, and which section (Buildup, Drop, ...) it is in. Used by the Kosmik Router; the socket is only open while the
// Router's Djay option is on. djay may run on another computer, so it listens on every network interface; it only reads
// a few known addresses. Every packet is passed on to 127.0.0.1:7011 (kosmik-lyrics run --djay).
// Include after the socket headers (kz_socket).
#pragma once
#ifndef _WIN32
#include <fcntl.h>
#endif
#include <chrono>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <string>

namespace kz
{
class Djay
{
public:
	using Clock                   = std::chrono::steady_clock;
	static constexpr int kPort    = 7010;
	static constexpr int kForward = 7011;
	struct Deck
	{
		bool playing = false;
		float fader = 1.0f, meter = -300.0f, bpm = 0.0f, bar = 0.0f, barPhase = 0.0f;// barPhase 0-4
		std::string type, next;
		Clock::time_point typeAt = {};
	};
	Deck deck[ 4 ];
	float cross = 0.5f;
	int active  = -1;// the deck the room hears, -1 = none

	~Djay() { Close(); }
	// Reads what has arrived. True while djay is sending (something came within the last 2 s).
	bool Poll( bool on )
	{
		const auto now = Clock::now();
		if( !on )
		{
			Close();
			return false;
		}
		if( !open && now - triedAt > std::chrono::seconds( 5 ) )
			Open();
		if( open )
		{
			char b[ 4096 ];
			for( int i = 0; i < 2000; ++i )
			{
				const auto n = recv( in, b, sizeof( b ), 0 );
				if( n <= 0 )
					break;
				heardAt = now;
				sendto( out, b, (size_t)n, 0, (sockaddr*)&to, sizeof( to ) );
				Parse( b, (int)n, 0, now );
			}
		}
		const bool fresh = open && now - heardAt < std::chrono::seconds( 2 );
		if( !fresh )
			active = -1;
		else
			Pick();
		return fresh;
	}

private:
	void Open()
	{
		triedAt = Clock::now();
		in      = socket( AF_INET, SOCK_DGRAM, 0 );
		sockaddr_in a;
		std::memset( &a, 0, sizeof( a ) );
		a.sin_family      = AF_INET;
		a.sin_port        = htons( kPort );
		a.sin_addr.s_addr = htonl( INADDR_ANY );
		if( bind( in, (sockaddr*)&a, sizeof( a ) ) != 0 )// another Router (or program) has the port: try again later
		{
			CloseSocket( in );
			return;
		}
#ifdef _WIN32
		u_long nb = 1;
		ioctlsocket( in, FIONBIO, &nb );
#else
		fcntl( in, F_SETFL, O_NONBLOCK );
#endif
		out = socket( AF_INET, SOCK_DGRAM, 0 );
		to  = a;
		to.sin_port        = htons( kForward );
		to.sin_addr.s_addr = htonl( INADDR_LOOPBACK );
		open = true;
	}
	void Close()
	{
		if( !open )
			return;
		CloseSocket( in );
		CloseSocket( out );
		open   = false;
		active = -1;
	}
	static void CloseSocket( kz_socket s )
	{
#ifdef _WIN32
		closesocket( s );
#else
		close( s );
#endif
	}
	static uint32_t U32( const char* p )
	{
		uint32_t v;
		std::memcpy( &v, p, 4 );
		return ntohl( v );
	}
	static bool Str( const char* b, int n, int& i, std::string& s )
	{
		const int start = i;
		while( i < n && b[ i ] )
			++i;
		if( i >= n )
			return false;
		s.assign( b + start, (size_t)( i - start ) );
		i = ( i / 4 + 1 ) * 4;
		return true;
	}
	void Parse( const char* b, int n, int depth, Clock::time_point now )
	{
		if( n >= 16 && std::memcmp( b, "#bundle", 8 ) == 0 )
		{
			for( int i = 16; depth < 4 && i + 4 <= n; )
			{
				const uint32_t size = U32( b + i );
				i += 4;
				if( size > (uint32_t)( n - i ) )
					return;
				Parse( b + i, (int)size, depth + 1, now );
				i += (int)size;
			}
			return;
		}
		int i = 0;
		std::string a, t, s;
		if( !Str( b, n, i, a ) || i > n || a.compare( 0, 6, "/djay/" ) != 0 )
			return;
		float v       = 0.0f;
		bool haveText = false;
		if( i < n && !Str( b, n, i, t ) )
			return;
		if( t.size() > 1 && t[ 1 ] == 'f' && i + 4 <= n )
		{
			const uint32_t u = U32( b + i );
			std::memcpy( &v, &u, 4 );
		}
		else if( t.size() > 1 && t[ 1 ] == 'i' && i + 4 <= n )
			v = (float)(int32_t)U32( b + i );
		else if( t.size() > 1 && t[ 1 ] == 's' )
			haveText = Str( b, n, i, s );
		if( !( v == v ) )
			return;
		if( a == "/djay/mixer/crossfader" )
		{
			cross = v;
			return;
		}
		size_t p = a.find( "/turntable" );
		if( p == std::string::npos || p + 11 >= a.size() )
			return;
		const int k = a[ p + 10 ] - '1';
		if( k < 0 || k > 3 )
			return;
		Deck& d             = deck[ k ];
		const std::string r = a.substr( p + 11 );
		if( r == "/lineFader" )
			d.fader = v;
		else if( r == "/meter" )
			d.meter = v;
		else if( r == "/playback/playing" )
			d.playing = v > 0.5f;
		else if( r == "/playback/bpm" )
			d.bpm = v;
		else if( r == "/playback/bar" )
			d.bar = v;
		else if( r == "/playback/barPhase" )
			d.barPhase = v;
		else if( r == "/playback/segment/upcomingType" )
			d.next = haveText ? s : "";
		else if( r == "/playback/segment/type" && d.type != ( haveText ? s : "" ) )
		{
			d.type   = haveText ? s : "";
			d.typeAt = now;
		}
	}
	// The loudest playing deck: line fader x crossfader (decks 1 and 3 left, 2 and 4 right). A clear lead is needed to take over.
	void Pick()
	{
		float score[ 4 ], best = 0.0f;
		int b = -1;
		for( int k = 0; k < 4; ++k )
		{
			const float side = k % 2 == 0 ? 1.0f - cross : cross;
			score[ k ]       = deck[ k ].playing ? deck[ k ].fader * ( side >= 0.5f ? 1.0f : side * 2.0f ) : 0.0f;
			if( score[ k ] > best )
			{
				best = score[ k ];
				b    = k;
			}
		}
		if( active >= 0 && score[ active ] > 0.02f && best < score[ active ] + 0.15f )
			return;
		active = best > 0.02f ? b : -1;
	}

	kz_socket in = 0, out = 0;
	sockaddr_in to;
	bool open = false;
	Clock::time_point heardAt = {}, triedAt = {};
};
}// namespace kz

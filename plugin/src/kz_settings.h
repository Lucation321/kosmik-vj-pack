// Per-computer settings for the Kosmik plugins: "Kosmik settings.txt" next to the plugins (Arena's "Extra Effects"
// folder). The plugin writes a commented default file the first time it runs, and re-reads it live (at most every
// 2 s), so a change takes effect without restarting Arena. One file per computer, so the same composition can run at
// full quality on a fast machine and lower on a slow one.
#pragma once
#include <algorithm>
#include <cctype>
#include <chrono>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <mutex>
#include <string>
#ifdef _WIN32
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#else
#include <dlfcn.h>
#endif
#include "kz_gl.h"

namespace kz
{
namespace fs = std::filesystem;

struct Settings
{
	std::string quality = "full";
	float scale         = 1.0f;// render scale the "Global" Resolution option uses
};

static const char* kSettingsDefault = R"(# Kosmik VJ Pack: settings for this computer.
# The Kosmik plugin reads this file while Arena runs; save it and the change shows within 2 seconds.

# quality: how many pixels the Kosmik visuals render before Arena scales them to the clip size.
#   full = 100 %   high = 75 %   medium = 50 %   low = 33 %   (or a percentage, e.g. 60)
# Lower it if Arena stutters (a Kosmik clip's FPS value stays below ~50). Visuals that fill only part of
# the projector lose little. A clip's own Resolution parameter overrides this line for that clip;
# its default, "Global", follows it.
quality = full
)";

// The folder this plugin binary sits in (for a macOS bundle: the folder that holds the .bundle).
inline fs::path PluginFolder()
{
	static int anchor = 0;
#ifdef _WIN32
	HMODULE h = nullptr;
	if( !GetModuleHandleExW( GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
	                         reinterpret_cast< LPCWSTR >( &anchor ), &h ) )
		return fs::path();
	static wchar_t buf[ 32768 ];
	const DWORD n = GetModuleFileNameW( h, buf, 32768 );
	if( n == 0 || n >= 32768 )
		return fs::path();
	return fs::path( buf ).parent_path();
#else
	Dl_info info;
	if( !dladdr( static_cast< void* >( &anchor ), &info ) || !info.dli_fname )
		return fs::path();
	const fs::path bin( info.dli_fname );// .../Extra Effects/Kosmik.bundle/Contents/MacOS/Kosmik
	for( fs::path p = bin.parent_path(); !p.empty() && p != p.parent_path(); p = p.parent_path() )
		if( p.extension() == ".bundle" )
			return p.parent_path();
	return bin.parent_path();
#endif
}

inline float QualityScale( std::string q, bool& ok )
{
	ok = true;
	std::transform( q.begin(), q.end(), q.begin(), []( unsigned char c ) { return (char)std::tolower( c ); } );
	if( q == "full" )
		return 1.0f;
	if( q == "high" )
		return 0.75f;
	if( q == "medium" )
		return 0.5f;
	if( q == "low" )
		return 1.0f / 3.0f;
	char* end     = nullptr;
	const float v = std::strtof( q.c_str(), &end );
	if( end != q.c_str() && ( *end == 0 || *end == '%' ) && v > 0.0f )
		return std::max( 0.2f, std::min( 1.0f, v / 100.0f ) );
	ok = false;
	return 1.0f;
}

class SettingsFile
{
public:
	static SettingsFile& Get()
	{
		static SettingsFile s;
		return s;
	}

	// Cheap to call every frame: looks at the file at most every 2 s and re-reads it only when it changed.
	Settings Current()
	{
		std::lock_guard< std::mutex > lock( m );
		const auto now = std::chrono::steady_clock::now();
		if( started && now - lastCheck < std::chrono::seconds( 2 ) )
			return s;
		lastCheck = now;
		std::error_code ec;
		if( !started )
		{
			started = true;
			const fs::path folder = PluginFolder();
			if( !folder.empty() )
				path = folder / "Kosmik settings.txt";
			if( !path.empty() && !fs::exists( path, ec ) )
			{
				std::ofstream f( path, std::ios::binary );
				if( f )
					f << kSettingsDefault;
			}
		}
		if( path.empty() )
			return s;
		const auto t = fs::last_write_time( path, ec );
		if( ec || ( loaded && t == mtime ) )
			return s;
		mtime  = t;
		loaded = true;
		Read();
		return s;
	}

private:
	void Read()
	{
		std::ifstream f( path, std::ios::binary );
		Settings next;
		std::string line;
		while( std::getline( f, line ) )
		{
			const size_t hash = line.find( '#' );
			if( hash != std::string::npos )
				line.erase( hash );
			const size_t eq = line.find( '=' );
			if( eq == std::string::npos )
				continue;
			const std::string key = Trim( line.substr( 0, eq ) ), value = Trim( line.substr( eq + 1 ) );
			if( key == "quality" )
			{
				bool ok          = false;
				const float sc   = QualityScale( value, ok );
				next.quality     = ok ? value : "full";
				next.scale       = sc;
				if( !ok )
					Log( "settings: unknown quality \"" + value + "\", using full" );
			}
		}
		if( next.quality != s.quality || next.scale != s.scale || !logged )
			Log( "settings: quality = " + next.quality + " (" + std::to_string( (int)std::lround( next.scale * 100.0f ) ) + " %)" );
		logged = true;
		s      = next;
	}

	static std::string Trim( const std::string& x )
	{
		const size_t a = x.find_first_not_of( " \t\r\n" );
		const size_t b = x.find_last_not_of( " \t\r\n" );
		return a == std::string::npos ? std::string() : x.substr( a, b - a + 1 );
	}

	std::mutex m;
	Settings s;
	fs::path path;
	fs::file_time_type mtime{};
	std::chrono::steady_clock::time_point lastCheck{};
	bool started = false, loaded = false, logged = false;
};

}// namespace kz

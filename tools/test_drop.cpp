// Tests plugin/src/kz_drop.h without Arena or sound: c++ -std=c++17 -Iplugin/src tools/test_drop.cpp -o /tmp/t && /tmp/t
// With an argument "-" it reads "low rest" lines (60 per second) from stdin and prints the seconds of every drop.
#include "kz_drop.h"
#include <cmath>
#include <cstdio>
#include <cstring>
#include <vector>
int main( int argc, char** argv )
{
	kz::DropDetector d;
	float lo, re;
	if( argc > 1 && !std::strcmp( argv[ 1 ], "-" ) )
	{
		for( int i = 0; std::scanf( "%f %f", &lo, &re ) == 2; ++i )
			if( d.Step( 1 / 60.0f, lo, re ) )
				std::printf( "%d:%05.2f\n", i / 3600, ( i % 3600 ) / 60.0f );
		return 0;
	}
	struct Part { float seconds, bass, rest; };
	// groove 40, breakdown 16, drop (56), short gap 1.5, groove, silence between tracks 10, groove (no drop), volume down
	const std::vector< Part > song = { { 40, .8f, .6f }, { 16, .2f, .6f }, { 40, .8f, .6f }, { 1.5f, .2f, .6f }, { 20, .8f, .6f },
		                               { 10, 0, 0 }, { 30, .8f, .6f }, { 30, .7f, .5f }, { 16, .2f, .6f }, { 30, .75f, .6f } };
	std::vector< float > hits;
	float t = 0;
	for( const auto& p : song )
		for( int i = 0; i < p.seconds * 60; ++i, t += 1 / 60.0f )
		{
			const float beat = std::fmod( t, 0.5f );// kick at 120 BPM, gone after 0.2 s
			if( d.Step( 1 / 60.0f, beat < 0.2f ? p.bass : p.bass * 0.4f, p.rest ) )
				hits.push_back( t );
		}
	for( float h : hits )
		std::printf( "drop at %.2f s\n", h );
	const bool ok = hits.size() == 2 && std::fabs( hits[ 0 ] - 56 ) < 0.6f && std::fabs( hits[ 1 ] - 203.5f ) < 0.6f;
	std::puts( ok ? "ok" : "FAILED (expected about 56 and 203.5)" );
	return ok ? 0 : 1;
}

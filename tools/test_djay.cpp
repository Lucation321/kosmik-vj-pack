// Checks plugin/src/kz_djay.h against tools/djay_sim.py (no sound, no Arena):
//   clang++ -std=c++17 -Iplugin/src tools/test_djay.cpp -o build/test_djay && (python3 tools/djay_sim.py & build/test_djay 60)
#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <unistd.h>
#include <cstdio>
#include <thread>
typedef int kz_socket;
#include "kz_djay.h"
int main( int argc, char** argv )
{
	kz::Djay d;
	std::string last;
	for( int i = 0; i < 60 * ( argc > 1 ? atoi( argv[ 1 ] ) : 30 ); ++i )
	{
		const bool on      = d.Poll( true );
		const std::string s = !on || d.active < 0 ? "-" : std::to_string( d.active + 1 ) + " " + d.deck[ d.active ].type + " > " + d.deck[ d.active ].next;
		if( s != last )
			printf( "%s  bar %.0f phase %.2f\n", ( last = s ).c_str(), d.active < 0 ? 0 : d.deck[ d.active ].bar, d.active < 0 ? 0 : d.deck[ d.active ].barPhase ), fflush( stdout );
		std::this_thread::sleep_for( std::chrono::milliseconds( 16 ) );
	}
}

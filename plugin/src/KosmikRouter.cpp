// Kosmik Router: an effect that sits on the composition and makes the Hercules work like the old TouchDesigner
// mapper. Arena's own MIDI shortcuts send every deck control to a parameter of this effect; the router remembers
// which group each deck has selected and forwards the control over OSC to that group's layer: left deck = layer A,
// right deck = layer B (group g = layers 2g-1 and 2g). Knobs use soft takeover per layer. The picture passes through.
#include <FFGLSDK.h>
#include "kz_gl.h"
#include <array>
#include <cmath>
#include <cstring>
#include <map>
#include <string>
#include <vector>
#ifdef _WIN32
#include <winsock2.h>
#include <ws2tcpip.h>
#pragma comment( lib, "ws2_32.lib" )
typedef SOCKET kz_socket;
#else
#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <unistd.h>
typedef int kz_socket;
#endif

using namespace ffglqs;

namespace
{
// Minimal OSC sender to Arena's OSC input (127.0.0.1:7000).
class OscOut
{
public:
	OscOut()
	{
#ifdef _WIN32
		WSADATA w;
		WSAStartup( MAKEWORD( 2, 2 ), &w );
#endif
		sock = socket( AF_INET, SOCK_DGRAM, 0 );
		std::memset( &to, 0, sizeof( to ) );
		to.sin_family      = AF_INET;
		to.sin_port        = htons( 7000 );
		to.sin_addr.s_addr = htonl( INADDR_LOOPBACK );
	}
	~OscOut()
	{
#ifdef _WIN32
		closesocket( sock );
#else
		close( sock );
#endif
	}
	void SendFloat( const std::string& address, float v )
	{
		std::vector< char > b;
		Pad( b, address );
		Pad( b, ",f" );
		uint32_t bits;
		std::memcpy( &bits, &v, 4 );
		for( int i = 3; i >= 0; --i )
			b.push_back( (char)( ( bits >> ( i * 8 ) ) & 0xff ) );
		sendto( sock, b.data(), (int)b.size(), 0, (const sockaddr*)&to, sizeof( to ) );
	}

private:
	static void Pad( std::vector< char >& b, const std::string& s )
	{
		b.insert( b.end(), s.begin(), s.end() );
		size_t n = 4 - ( s.size() % 4 );
		b.insert( b.end(), n, '\0' );
	}
	kz_socket sock;
	sockaddr_in to;
};

const char* kPassThrough = R"GLSL(
void main() { fragColor = texture( inputTexture, i_uv ); }
)GLSL";

// What a deck control does on its layer.
enum class Target
{
	SourceParam,// the visual's own parameter on every clip slot of the layer (only the playing one is visible)
	Opacity,
	Zoom
};
struct Control
{
	std::string suffix;     // router parameter name after the deck letter, e.g. "Hue" -> "LHue"
	Target target;
	std::string sourceParam;// lowercase plugin parameter for SourceParam
	float initial;          // what the layer has before the router ever sent anything (the visual's calm default)
};
const std::vector< Control > kControls = {
	{ "Hue", Target::SourceParam, "hue", 0.0f },
	{ "Speed", Target::SourceParam, "speed", 0.3f },
	{ "Organic", Target::SourceParam, "organic", 0.3f },
	{ "Glitch", Target::SourceParam, "glitch", 0.0f },
	{ "Audio", Target::SourceParam, "audio", 0.5f },
	{ "Volume", Target::Opacity, "", 1.0f },
	{ "Tempo", Target::Zoom, "", 0.5f },// fader centre = 100 %
};
// OSC name of the plugin that holds the visuals ("kosmik" once Phase 2 merges every visual into one plugin).
#ifndef KOSMIK_VISUALS_PLUGIN
#define KOSMIK_VISUALS_PLUGIN "kosmik"
#endif
const std::string kVisualsPlugin = KOSMIK_VISUALS_PLUGIN;
const int kLayers    = 8;
const int kClipSlots = 8;
const float kPickup  = 0.04f;// soft takeover: the knob takes over once it is this close to the layer's value

// Tempo fader -> Arena layer zoom (Transform > Scale, 0-1 = 0-1000 %), as in mapping v5: centre 100 % with a small
// dead zone, exponential to 400 % at one end and 25 % at the other.
float ZoomFromFader( float f )
{
	const float d = f - 0.5f;
	if( std::fabs( d ) < 0.02f )
		return 0.1f;
	const float t   = ( std::fabs( d ) - 0.02f ) / 0.48f;
	const float pct = d > 0 ? std::pow( 4.0f, t ) : std::pow( 0.25f, t );
	return 0.1f * pct;
}
}// namespace

class KosmikRouter : public Effect
{
public:
	KosmikRouter()
	{
		for( const char* deck : { "L", "R" } )
		{
			for( int g = 1; g <= 4; ++g )
				AddParam( ParamTrigger::Create( std::string( deck ) + "Group" + std::to_string( g ) ) );
			for( const auto& c : kControls )
				AddParam( Param::Create( std::string( deck ) + c.suffix, c.initial ) );
		}
		// Text parameter added by hand: the quickstart AddParam would register it with a float default.
		statusIndex = (unsigned int)params.size();
		pStatus     = ParamText::create( "Status", "L: Out 1  R: Out 1" );
		SetParamInfo( statusIndex, "Status", FF_TYPE_TEXT, pStatus->text.c_str() );
		params.push_back( pStatus );

		for( auto& layer : layerValue )
			for( size_t i = 0; i < kControls.size(); ++i )
				layer[ i ] = kControls[ i ].initial;
		for( auto& d : lastKnob )
			d.fill( -1.0f );
		for( auto& d : pickedUp )
			d.fill( false );
		SetFragmentShader( kPassThrough );
	}

	FFResult SetFloatParameter( unsigned int index, float value ) override
	{
		if( index < params.size() && params[ index ]->GetType() == FF_TYPE_EVENT )
			latch.Note( index, value );
		return Effect::SetFloatParameter( index, value );
	}

	void Update() override
	{
		for( int d = 0; d < 2; ++d )
		{
			const std::string deck = d == 0 ? "L" : "R";
			for( int g = 1; g <= 4; ++g )
			{
				const unsigned int idx = (unsigned int)( d * ( 4 + kControls.size() ) + ( g - 1 ) );// see the constructor's order
				auto p = GetParam( deck + "Group" + std::to_string( g ) );
				const bool pressed = latch.Take( idx ) || ( p && p->GetValue() > 0.5f );
				if( pressed && group[ d ] != g )
				{
					group[ d ] = g;
					pickedUp[ d ].fill( false );// new target layer: every knob waits for pickup again
					statusDirty = true;
				}
			}
			const int layer = 2 * group[ d ] - 1 + d;// left = A (odd), right = B (even)
			for( size_t i = 0; i < kControls.size(); ++i )
			{
				const float v = GetParam( deck + kControls[ i ].suffix )->GetValue();
				if( v == lastKnob[ d ][ i ] )
					continue;
				const float prev  = lastKnob[ d ][ i ];
				lastKnob[ d ][ i ] = v;
				float& current    = layerValue[ layer - 1 ][ i ];
				if( !pickedUp[ d ][ i ] )
				{
					const bool crossed = prev >= 0.0f && ( ( prev - current ) * ( v - current ) <= 0.0f );
					if( std::fabs( v - current ) > kPickup && !crossed )
						continue;// soft takeover: not there yet
					pickedUp[ d ][ i ] = true;
				}
				current = v;
				Send( layer, kControls[ i ], v );
			}
		}
		if( statusDirty )
		{
			statusDirty = false;
			const std::string s = "L: Out " + std::to_string( group[ 0 ] ) + "  R: Out " + std::to_string( group[ 1 ] );
			pStatus->text = s;
			RaiseParamEvent( statusIndex, FF_EVENT_FLAG_VALUE );
		}
	}

private:
	void Send( int layer, const Control& c, float v )
	{
		const std::string L = "/composition/layers/" + std::to_string( layer );
		switch( c.target )
		{
		case Target::SourceParam:
		{
			for( int clip = 1; clip <= kClipSlots; ++clip )
				osc.SendFloat( L + "/clips/" + std::to_string( clip ) + "/video/source/" + kVisualsPlugin + "/" + c.sourceParam, v );
			break;
		}
		case Target::Opacity:
			osc.SendFloat( L + "/video/opacity", v );
			break;
		case Target::Zoom:
			osc.SendFloat( L + "/video/effects/transform/scale", ZoomFromFader( v ) );
			break;
		}
	}

	OscOut osc;
	std::shared_ptr< ParamText > pStatus;
	kz::Latch latch;
	unsigned int statusIndex = 0;
	int group[ 2 ]   = { 1, 1 };
	bool statusDirty = true;
	std::array< std::array< float, 7 >, kLayers > layerValue;
	std::array< std::array< float, 7 >, 2 > lastKnob;
	std::array< std::array< bool, 7 >, 2 > pickedUp;
};

static PluginInstance p = Effect::CreatePlugin< KosmikRouter >( {
	"KZRT",         // plugin ID, the same on Mac and Windows
	"Kosmik Router" // name in Arena's Effects
} );

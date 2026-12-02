// Kosmik Router: an effect that sits on the composition and makes the Hercules work like the old TouchDesigner
// mapper. Arena's own MIDI shortcuts send every deck control to a parameter of this effect; the router remembers
// which group each deck has selected and forwards the control over OSC to that group's layer: left deck = layer A,
// right deck = layer B (group g = layers 2g-1 and 2g). Knobs use soft takeover per layer. The picture passes through.
#include <FFGLSDK.h>
#include "kz_gl.h"
#include <algorithm>
#include <array>
#include <chrono>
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
#include "kz_arena_rest.h"
#include "kz_djay.h"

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
uniform vec2 maxUV;
uniform vec4 uDrop;// flash, brightness, picture size, -
void main()
{
	vec2 uv   = ( i_uv - 0.5 * maxUV ) / uDrop.z + 0.5 * maxUV;
	vec4 c    = texture( inputTexture, clamp( uv, vec2( 0.0 ), maxUV ) );
	float in_ = step( 0.0, uv.x ) * step( 0.0, uv.y ) * step( uv.x, maxUV.x ) * step( uv.y, maxUV.y );
	c.rgb     = c.rgb * in_ * uDrop.y * ( 1.0 + 3.0 * uDrop.x ) + vec3( 0.6 * uDrop.x );
	fragColor = vec4( c.rgb, max( c.a, uDrop.x * 0.6 ) );
}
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
// Layer and group effects the pads switch (names as in Arena's OSC addresses) and their dry/wet amount parameter.
const char* kFx[ 4 ] = { "strobe", "shiftrgb", "fragment", "mirrorquad" };
// SHIFT + knob = effect amount (mapping v5): FILTER (Hue) -> Mirror Quad, LOW (Speed) -> Fragment, MID (Organic) ->
// Shift RGB, HIGH (Glitch) -> Strobe. Index into kControls -> effect, -1 = no shift function.
const int kShiftFx[ 7 ] = { 3, 2, 1, 0, -1, -1, -1 };
const int kHue = 0, kGlitch = 3, kAudio = 4, kTempo = 6;
const float kBurstGlitch = 0.85f;// SYNC (hold) and DROP: glitch level of the burst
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

		// Phase 5 (Hercules preset), appended after Status: never reorder or rename (compositions store by index).
		for( const char* deck : { "L", "R" } )
		{
			const std::string D = deck;
			AddParam( Param::Create( D + "Shift", 0.0f ) );// SHIFT held (note velocity: on > 0.5)
			for( int i = 1; i <= 4; ++i )
				AddParam( Param::Create( D + "Fx" + std::to_string( i ), 0.0f ) );// pads 5-8: layer effect while held
			for( int i = 1; i <= 4; ++i )
				AddParam( ParamTrigger::Create( D + "FxLatch" + std::to_string( i ) ) );// SHIFT + pads 5-8
			for( int i = 1; i <= 4; ++i )
				AddParam( Param::Create( D + "GFx" + std::to_string( i ), 0.0f ) );// page 2 pads 1-4: group effect held
			for( int i = 1; i <= 4; ++i )
				AddParam( ParamTrigger::Create( D + "GFxLatch" + std::to_string( i ) ) );// page 2 SHIFT + pads 1-4
			for( int i = 1; i <= 4; ++i )
				AddParam( Param::Create( D + "FxAmt" + std::to_string( i ), 1.0f ) );// SHIFT + knob: effect amount
			for( const char* t : { "NextScene", "Drop", "Cue", "Play", "StoreLook", "NextLook", "Hide", "HideGroup" } )
				AddParam( ParamTrigger::Create( D + t ) );
			AddParam( Param::Create( D + "Burst", 0.0f ) ); // SYNC held
			AddParam( Param::Create( D + "Freeze", 0.0f ) );// jog top touched
			AddParam( Param::Create( D + "Scrub", 0.5f ) ); // jog top turn (relative CC, re-centred by the router)
			AddParam( Param::Create( D + "Spin", 0.5f ) );  // jog outer ring (relative CC): hue spin
		}
		AddParam( Param::Create( "HueNudge", 0.5f ) );// BROWSE turn (relative): every layer's hue
		AddParam( Param::Create( "DeckStep", 0.5f ) );// SHIFT + BROWSE turn (relative): next / previous deck
		// Autopilot, appended after DeckStep.
		autoIndex = (unsigned int)params.size();
		AddParam( ParamBool::Create( "Autopilot", false ) );
		pEvery = ParamOption::Create( "AutoEvery", { { "4 bars", 4 }, { "8 bars", 8 }, { "16 bars", 16 }, { "32 bars", 32 } }, 2 );
		AddParam( pEvery );
		pIdle = ParamRange::Create( "AutoIdle", 2.0f, { 0.0f, 10.0f } );// minutes without a touch before it drives
		AddParam( pIdle );
		pDo = ParamOption::Create( "AutoDo", { { "Scenes", 0 }, { "Scenes + hue", 1 }, { "Scenes + hue + clips", 2 } }, 1 );
		AddParam( pDo );
		// Beat-exact, appended after AutoDo: one switch for every clip. "Clip" = leave each clip's own setting alone.
		const char* kAll[ 3 ]                                     = { "AllDrops", "AllBeat", "AllSceneOn" };
		const std::vector< std::vector< std::string > > kAllNames = { { "Clip", "Off", "Flash", "Next scene", "Flash + scene" },
																	  { "Clip", "Audio", "Tempo" },
																	  { "Clip", "Now", "Beat", "Bar" } };
		for( int i = 0; i < 3; ++i )
		{
			std::vector< ParamOption::Option > o;
			for( size_t k = 0; k < kAllNames[ i ].size(); ++k )
				o.push_back( { kAllNames[ i ][ k ], (float)k } );
			AddParam( pAll[ i ] = ParamOption::Create( kAll[ i ], o ) );
		}
		// Appended after AllSceneOn: what a touch does while the Autopilot is on.
		pTouch = ParamOption::Create( "AutoTouch", { { "Wait", 0 }, { "Stop", 1 }, { "Keep going", 2 } }, 2 );
		AddParam( pTouch );
		// Appended after AutoTouch: what to do with the sections djay Pro 6 sends (kz_djay.h), and how strongly.
		pDjay = ParamOption::Create( "Djay", { { "Off", 0 }, { "Strobe builds", 1 }, { "Flash + scene", 2 }, { "Dark, then bang", 3 }, { "Mix", 4 } } );
		AddParam( pDjay );
		pDjayAmt = ParamRange::Create( "DjayAmount", 0.8f, { 0.0f, 1.0f } );
		AddParam( pDjayAmt );
		// Page 2 pads pick their group with their own parameters: a mode button's light would put the controller on page 1.
		for( const char* deck : { "L", "R" } )
			for( int g = 1; g <= 4; ++g )
				AddParam( ParamTrigger::Create( std::string( deck ) + "Page" + std::to_string( g ) ) );
		for( auto& l : scrub )
			l = 0.5f;
		for( auto& l : fxLatched )
			l.fill( false );
		for( auto& g : gfxLatched )
			g.fill( false );
		for( auto& l : fxHeld )
			l.fill( false );
		for( auto& g : gfxHeld )
			g.fill( false );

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
		// Any change that comes from outside = somebody plays: the autopilot waits. Arena repeats values and sends back
		// the ones the router set itself; those are equal to the current value and don't count.
		if( index < autoIndex && index != statusIndex )
		{
			const bool event = params[ index ]->GetType() == FF_TYPE_EVENT;
			if( event ? value > 0.5f : value != params[ index ]->GetValue() )
				lastTouch = Clock::now();
		}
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
				const bool paged   = Fired( deck + "Page" + std::to_string( g ) );
				const bool pressed = latch.Take( idx ) || ( p && p->GetValue() > 0.5f ) || paged;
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
				float prev        = lastKnob[ d ][ i ];
				lastKnob[ d ][ i ] = v;
				size_t j          = i;
				if( Held( deck + "Shift" ) && prev >= 0.0f )
				{
					pickedUp[ d ][ i ] = false;// the knob leaves its visual value: pick it up again after SHIFT
					if( kShiftFx[ i ] >= 0 )
					{
						SendFxAmount( layer, kShiftFx[ i ], v );
						continue;
					}
					if( i != (size_t)kTempo )
						continue;
					j = kAudio;// SHIFT + tempo fader = audio sensitivity (soft takeover against the layer's Audio)
					if( shiftTempoPrev[ d ] < 0.0f )
						prev = -1.0f;
					else
						prev = shiftTempoPrev[ d ];
					shiftTempoPrev[ d ] = v;
					float& cur = layerValue[ layer - 1 ][ j ];
					const bool crossed = prev >= 0.0f && ( ( prev - cur ) * ( v - cur ) <= 0.0f );
					if( std::fabs( v - cur ) > kPickup && !crossed )
						continue;
					cur = v;
					Send( layer, kControls[ j ], v );
					continue;
				}
				(void)j;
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
		UpdatePhase5();
		UpdateDjay();
		UpdateAutopilot();
		UpdateAll();
		if( statusDirty )
		{
			statusDirty = false;
			std::string s = "L: Out " + std::to_string( group[ 0 ] ) + "  R: Out " + std::to_string( group[ 1 ] );
			if( deckSteps != 0 )
				s += std::string( "  DECK " ) + ( deckSteps > 0 ? "+" : "" ) + std::to_string( deckSteps );
			if( autoState > 0 )
				s += autoState == 1 ? "  AUTO waits" : autoState == 2 ? "  AUTO" : "  AUTO (no clips: web server off)";
			s += djayText;
			pStatus->text = s;
			RaiseParamEvent( statusIndex, FF_EVENT_FLAG_VALUE );
		}
	}

private:
	using Clock = std::chrono::steady_clock;
	float Value( const std::string& name )
	{
		auto p = GetParam( name );
		return p ? p->GetValue() : 0.0f;
	}
	bool Held( const std::string& name ) { return Value( name ) > 0.5f; }
	bool Fired( const std::string& name )
	{
		for( unsigned int i = 0; i < params.size(); ++i )
			if( params[ i ]->GetName() == name )
				return latch.Take( i ) || params[ i ]->GetValue() > 0.5f;
		return false;
	}
	// Endless encoders (Arena's MIDI mode "Relative", kRelativeSteps steps over the range): every click moves the
	// parameter a step away from the neutral 0.5. The router counts the steps and puts it back, so it never hits an end.
	static constexpr float kRelativeSteps = 128.0f;// numSteps of the relative shortcuts in tools/make_midi_preset.py
	int Steps( const std::string& name )
	{
		auto p = GetParam( name );
		if( !p )
			return 0;
		const float v = p->GetValue();
		if( std::fabs( v - 0.5f ) < 0.003f )
			return 0;
		p->SetValue( 0.5f );
		for( unsigned int i = 0; i < params.size(); ++i )
			if( params[ i ] == p )
				RaiseParamEvent( i, FF_EVENT_FLAG_VALUE );
		return (int)std::lround( ( v - 0.5f ) * kRelativeSteps );
	}
	void SendClips( int layer, const std::string& param, float v )
	{
		const std::string L = "/composition/layers/" + std::to_string( layer );
		for( int clip = 1; clip <= kClipSlots; ++clip )
			osc.SendFloat( L + "/clips/" + std::to_string( clip ) + "/video/source/" + kVisualsPlugin + "/" + param, v );
	}
	// Arena takes a press as a single 1 (a 1 followed by a 0 is ignored, two presses in one frame count once).
	void Press( const std::string& address ) { osc.SendFloat( address, 1.0f ); }
	void SendFxAmount( int layer, int fx, float v )
	{
		osc.SendFloat( "/composition/layers/" + std::to_string( layer ) + "/video/effects/" + kFx[ fx ] + "/opacity", v );
	}
	void SendLayerFx( int layer, int fx )
	{
		const bool on = fxHeld[ layer - 1 ][ fx ] || fxLatched[ layer - 1 ][ fx ];
		osc.SendFloat( "/composition/layers/" + std::to_string( layer ) + "/video/effects/" + kFx[ fx ] + "/bypassed", on ? 0.0f : 1.0f );
	}
	void SendGroupFx( int g, int fx )
	{
		const bool on = gfxHeld[ g - 1 ][ fx ] || gfxLatched[ g - 1 ][ fx ];
		osc.SendFloat( "/composition/groups/" + std::to_string( g ) + "/video/effects/" + kFx[ fx ] + "/bypassed", on ? 0.0f : 1.0f );
	}
	void SetHue( int layer, float h )
	{
		h -= std::floor( h );
		layerValue[ layer - 1 ][ kHue ] = h;
		SendClips( layer, "hue", h );
	}

	void UpdatePhase5()
	{
		const auto now = Clock::now();
		for( int d = 0; d < 2; ++d )
		{
			const std::string D = d == 0 ? "L" : "R";
			const int g         = group[ d ];
			const int layer     = 2 * g - 1 + d;
			const bool shift    = Held( D + "Shift" );
			if( !shift )
				shiftTempoPrev[ d ] = -1.0f;
			for( int i = 0; i < 4; ++i )
			{
				const std::string n = std::to_string( i + 1 );
				const bool h        = Held( D + "Fx" + n );
				if( h != fxHeld[ layer - 1 ][ i ] )
				{
					fxHeld[ layer - 1 ][ i ] = h;
					SendLayerFx( layer, i );
				}
				if( Fired( D + "FxLatch" + n ) )
				{
					fxLatched[ layer - 1 ][ i ] = !fxLatched[ layer - 1 ][ i ];
					SendLayerFx( layer, i );
				}
				const bool gh = Held( D + "GFx" + n );
				if( gh != gfxHeldBy[ d ][ i ] )
				{
					gfxHeldBy[ d ][ i ] = gh;
					gfxHeld[ g - 1 ][ i ] = gh;
					SendGroupFx( g, i );
				}
				if( Fired( D + "GFxLatch" + n ) )
				{
					gfxLatched[ g - 1 ][ i ] = !gfxLatched[ g - 1 ][ i ];
					SendGroupFx( g, i );
				}
				const float amt = Value( D + "FxAmt" + n );
				if( amt != lastAmt[ d ][ i ] )
				{
					if( lastAmt[ d ][ i ] >= 0.0f )
						SendFxAmount( layer, i, amt );
					lastAmt[ d ][ i ] = amt;
				}
			}
			if( Fired( D + "NextScene" ) )
				SendClips( layer, "nextscene", 1.0f );
			const bool cue  = Fired( D + "Cue" );
			const bool play = Fired( D + "Play" );
			if( Fired( D + "StoreLook" ) || ( cue && shift ) )
				SendClips( layer, "storelook", 1.0f );
			else if( cue )
			{
				SendClips( layer, "reset", 1.0f );
				osc.SendFloat( "/composition/layers/" + std::to_string( layer ) + "/video/effects/transform/scale", 0.1f );
				scrub[ layer - 1 ] = 0.5f;
				for( size_t i = 0; i < kControls.size(); ++i )
					if( kControls[ i ].target == Target::SourceParam )
						layerValue[ layer - 1 ][ i ] = kControls[ i ].initial;// approximate: the visual's own defaults
				layerValue[ layer - 1 ][ kTempo ] = 0.5f;
				pickedUp[ d ].fill( false );
			}
			if( Fired( D + "NextLook" ) || ( play && shift ) )
				SendClips( layer, "nextlook", 1.0f );
			if( Fired( D + "Hide" ) )
			{
				layerHidden[ layer - 1 ] = !layerHidden[ layer - 1 ];
				osc.SendFloat( "/composition/layers/" + std::to_string( layer ) + "/bypassed", layerHidden[ layer - 1 ] ? 1.0f : 0.0f );
			}
			if( Fired( D + "HideGroup" ) )
			{
				groupHidden[ g - 1 ] = !groupHidden[ g - 1 ];
				osc.SendFloat( "/composition/groups/" + std::to_string( g ) + "/bypassed", groupHidden[ g - 1 ] ? 1.0f : 0.0f );
			}
			// Glitch burst: SYNC held, or DROP (0.4 s burst + next scene).
			if( Fired( D + "Drop" ) )
			{
				dropUntil[ d ] = now + std::chrono::milliseconds( 400 );
				SendClips( layer, "dropnow", 1.0f );// next scene at once, whatever "Scene on" says
			}
			const bool burst = Held( D + "Burst" ) || now < dropUntil[ d ];
			if( burst != bursting[ d ] )
			{
				bursting[ d ]   = burst;
				burstLayer[ d ] = burst ? layer : burstLayer[ d ];
				SendClips( burstLayer[ d ], "glitch", burst ? kBurstGlitch : layerValue[ burstLayer[ d ] - 1 ][ kGlitch ] );
			}
			const bool frz = Held( D + "Freeze" );
			if( frz != frozen[ d ] )
			{
				frozen[ d ]      = frz;
				freezeLayer[ d ] = frz ? layer : freezeLayer[ d ];
				SendClips( freezeLayer[ d ], "freeze", frz ? 1.0f : 0.0f );
			}
			if( int n = Steps( D + "Scrub" ) )
			{
				float& sc = scrub[ layer - 1 ];
				sc += 0.002f * n;
				sc -= std::floor( sc );// endless: the visual counts the wrap from 1 to 0 as going on
				SendClips( layer, "scrub", sc );
			}
			// Jog ring: the Hercules sends nothing when it is turned slowly and a burst when it is turned fast, so a flick is
			// one hue step (and one more every 0.3 s while it keeps turning), faded in over 0.25 s.
			if( int n = Steps( D + "Spin" ) )
			{
				if( now - spinLast[ d ] > std::chrono::milliseconds( 150 ) || ( n > 0 ) != ( spinSum[ d ] > 0 ) )
					spinSum[ d ] = 0;
				spinSum[ d ] += n;
				spinLast[ d ] = now;
				if( std::abs( spinSum[ d ] ) >= 8 && now - spinStep[ d ] > std::chrono::milliseconds( 300 ) )
				{
					spinStep[ d ]  = now;
					glide[ d ]     = n > 0 ? kHueFlick : -kHueFlick;
					glideLayer[ d ] = layer;
				}
			}
			if( glide[ d ] != 0.0f )
			{
				const float dt   = std::fmin( 0.1f, std::chrono::duration< float >( now - lastUpdate5 ).count() );
				const float move = std::copysign( std::fmin( std::fabs( glide[ d ] ), kHueFlick * dt / 0.25f ), glide[ d ] );
				glide[ d ] -= move;
				SetHue( glideLayer[ d ], layerValue[ glideLayer[ d ] - 1 ][ kHue ] + move );
				pickedUp[ d ][ kHue ] = false;
			}
		}
		lastUpdate5 = now;
		if( int n = Steps( "HueNudge" ) )
		{
			for( int l = 1; l <= kLayers; ++l )
				SetHue( l, layerValue[ l - 1 ][ kHue ] + 0.01f * n );
			pickedUp[ 0 ][ kHue ] = pickedUp[ 1 ][ kHue ] = false;
		}
		// Deck steps as in mapping v5: collect clicks, switch 0.6 s after the last one, never within 3 s of the last switch.
		if( int n = Steps( "DeckStep" ) )
		{
			deckSteps += n > 0 ? 1 : -1;
			lastDeckClick = now;
			statusDirty   = true;
		}
		if( deckSteps != 0 && deckPresses == 0 && now - lastDeckClick > std::chrono::milliseconds( 600 ) &&
			now - lastDeckSwitch > std::chrono::seconds( 3 ) )
		{
			deckPresses = deckSteps;// sent one per 120 ms below
			deckSteps   = 0;
			statusDirty = true;
		}
		if( deckPresses != 0 && now - lastDeckSwitch > std::chrono::milliseconds( 120 ) )
		{
			Press( deckPresses > 0 ? "/composition/selectnextdeck" : "/composition/selectprevdeck" );
			deckPresses += deckPresses > 0 ? -1 : 1;
			lastDeckSwitch = now;
		}
	}

	// Sent on a change and again every 3 s, because another deck brings other clips.
	void UpdateAll()
	{
		const char* names[ 3 ] = { "drops", "beat", "sceneon" };
		const auto now         = Clock::now();
		const bool again       = now - lastAll > std::chrono::seconds( 3 );
		if( again )
			lastAll = now;
		for( int i = 0; i < 3; ++i )
		{
			const int v = (int)std::lround( pAll[ i ]->GetRealValue() );
			if( v > 0 && ( again || v != sentAll[ i ] ) )
				for( int l = 1; l <= kLayers; ++l )
					SendClips( l, names[ i ], (float)( v - 1 ) / (float)( pAll[ i ]->options.size() - 2 ) );// Arena wants options as 0-1
			sentAll[ i ] = v;
		}
	}

	// Bars from the host's bar phase; if that stands still (no tempo, paused) the router's own clock counts on.
	bool NewBar()
	{
		const auto now    = Clock::now();
		const float secs  = std::chrono::duration< float >( now - lastBar ).count();
		const float barS  = bpm > 1.0f ? 240.0f / bpm : 2.0f;
		const bool wrap   = barPhase < lastPhase - 0.5f && secs > barS * 0.4f;
		const bool moving = std::fabs( barPhase - lastPhase ) > 1e-5f;
		if( moving )
			lastMoving = now;
		lastPhase = barPhase;
		const bool standing = std::chrono::duration< float >( now - lastMoving ).count() > 1.0f;
		if( !wrap && !( standing && secs >= barS ) )
			return false;
		lastBar = now;
		return true;
	}
	void UpdateAutopilot()
	{
		const bool newBar = NewBar();// always counted, so switching on keeps the running phrase
		if( newBar )
			++bars;
		const auto now = Clock::now();
		int state      = 0;
		const int touch = (int)pTouch->GetRealValue();// 0 = wait AutoIdle minutes, 1 = a touch switches it off, 2 = ignore touches
		bool on         = Held( "Autopilot" );
		if( on && !autoWasOn )
			autoOnAt = now;
		if( on )
		{
			rest.Start();
			WatchClips();
			if( touch == 1 && lastTouch > autoOnAt + std::chrono::seconds( 1 ) )// 1 s: the hand that switched it on
			{
				on = false;
				SwitchOff( "Autopilot" );
			}
		}
		autoWasOn = on;
		if( on )
		{
			const int what    = (int)pDo->GetRealValue();
			const float quiet = std::chrono::duration< float >( now - lastTouch ).count();
			state             = touch != 0 || quiet >= pIdle->GetValue() * 60.0f ? 2 : 1;
			if( state == 2 )
			{
				if( what == 2 && now - rest.Get( 1 ).when > std::chrono::seconds( 10 ) )
					state = 3;
				const int every = (std::max)( 1, (int)pEvery->GetRealValue() );
				if( newSection )// djay says where the song changes: better than counting bars
					bars = 0;
				if( newSection && !newDrop )
					Phrase( what );
				else if( newDrop && what == 2 )
					NextClip( 2 * group[ ++phrases % 2 ] - 1 + phrases % 2 );
				else if( newBar && bars > 0 && bars % every == 0 )
					Phrase( what );
				// With "Keep going" the hue rests for a while after a touch, or the hue knobs could never be picked up.
				if( what >= 1 && !( touch == 2 && quiet < 8.0f ) && now - lastDrift > std::chrono::milliseconds( 250 ) )
				{
					// A slow drift instead of a jump: 0.05 (18 degrees) per phrase.
					const float barS = bpm > 1.0f ? 240.0f / bpm : 2.0f;
					lastDrift        = now;
					for( int d = 0; d < 2; ++d )
					{
						SetHue( 2 * group[ d ] - 1 + d, layerValue[ 2 * group[ d ] - 2 + d ][ kHue ] + 0.05f * 0.25f / ( barS * every ) );
						pickedUp[ d ][ kHue ] = false;
					}
				}
			}
		}
		if( state != autoState )
		{
			autoState   = state;
			statusDirty = true;
		}
	}
	// djay Pro 6 says which section plays and which comes next: build up tension in a Buildup, let go on the Drop.
	void UpdateDjay()
	{
		const auto now  = Clock::now();
		const float dt  = (std::min)( 0.1f, std::chrono::duration< float >( now - lastDjay ).count() );
		lastDjay        = now;
		const int mode  = (int)std::lround( pDjay->GetRealValue() );
		const bool on   = djay.Poll( mode > 0 );
		const float amt = pDjayAmt->GetValue();
		newSection = newDrop = false;
		std::string text = mode > 0 ? on ? "  djay" : "  djay?" : "";
		float strobe = 0.0f, dark = 0.0f;
		if( on && djay.active >= 0 )
		{
			const auto& d = djay.deck[ djay.active ];
			if( !d.type.empty() )
				text += ": " + d.type + ( d.next.empty() ? "" : " > " + d.next );
			const bool deckNew = djay.active != djayDeck;
			if( d.type != djayType || deckNew )
			{
				// A song faded in somewhere in the middle of its section is not a new section.
				newSection = !d.type.empty() && ( !deckNew || now - d.typeAt < std::chrono::seconds( 2 ) );
				djayType   = d.type;
				djayDeck   = djay.active;
				buildBar   = d.bar;
				if( newSection && d.type == "Drop" && now - lastDrop > std::chrono::seconds( 6 ) )
				{
					newDrop  = true;
					lastDrop = now;
					flash    = amt;
					dropBeat = d.bar * 4.0f + d.barPhase;
					dropHit  = 0;
					for( int k = 0; k < 2; ++k )
						SendClips( 2 * group[ k ] - 1 + k, "dropnow", 1.0f );
				}
				if( d.type == "Buildup" )// Mix: never the same look twice in a row
					buildLook = mode < 4 ? mode : mixLook = 4 - mixLook;// 1, 3, 1, 3: both are easy to see
				else if( !newDrop )
					buildLook = mode < 4 ? mode : buildLook;
			}
			const float beats = (std::max)( 0.0f, ( d.bar - buildBar ) * 4.0f + d.barPhase );
			if( d.type == "Buildup" )
			{
				const float p = 1.0f - std::exp( -beats / 20.0f );// the length isn't known: most of it after 8 bars
				if( buildLook == 1 )
				{
					const float rate = beats < 16.0f ? 1.0f : beats < 48.0f ? 2.0f : 4.0f;// flashes per beat
					strobe           = amt * ( 0.25f + 0.75f * p ) * ( std::fmod( d.barPhase * rate, 1.0f ) < 0.5f ? 0.0f : 1.0f );
				}
				else if( buildLook == 3 )
					dark = amt * p;
			}
			else if( d.type == "Drop" && lastDrop != Clock::time_point{} )
			{
				const float since = d.bar * 4.0f + d.barPhase - dropBeat;// beats since the drop hit
				if( since >= 0.0f && since < 8.0f )
					strobe = amt * ( std::fmod( d.barPhase * 4.0f, 1.0f ) < 0.5f ? 0.0f : 1.0f );
				const int hit = (int)since;
				if( since >= 0.0f && hit != dropHit )
				{
					dropHit = hit;
					if( hit > 0 && hit < 16 )
						flash = (std::max)( flash, amt * 0.6f );
					if( hit > 0 && hit % 16 == 0 )
						for( int k = 0; k < 2; ++k )
							SendClips( 2 * group[ k ] - 1 + k, "dropnow", 1.0f );
				}
			}
		}
		else
		{
			djayDeck = -1;
			djayType.clear();
		}
		if( text != djayText )
		{
			djayText    = text;
			statusDirty = true;
		}
		// Darkness comes slowly and opens at once on the drop (over a second when a buildup ends without one).
		darkNow = dark > darkNow ? dark : newDrop ? 0.0f : (std::max)( dark, darkNow - dt );
		flash *= std::exp( -dt * 7.0f );
		shader.Set( "uDrop", flash < 0.01f ? 0.0f : flash, ( 1.0f - 0.9f * strobe ) * ( 1.0f - 0.85f * darkNow ), 1.0f - 0.4f * darkNow, 0.0f );
	}
	void SwitchOff( const std::string& name )
	{
		for( unsigned int i = 0; i < params.size(); ++i )
			if( params[ i ]->GetName() == name )
			{
				params[ i ]->SetValue( 0.0f );
				RaiseParamEvent( i, FF_EVENT_FLAG_VALUE );
			}
	}
	// Every phrase: next scene on both decks' layers. With clips, the decks take turns: one changes its clip instead.
	void Phrase( int what )
	{
		++phrases;
		for( int d = 0; d < 2; ++d )
		{
			const int layer = 2 * group[ d ] - 1 + d;
			if( what == 2 && phrases % 2 == d && NextClip( layer ) )
				continue;
			SendClips( layer, "nextscene", 1.0f );
		}
	}
	// Connect the next non-empty column. A layer that plays nothing stays off.
	bool NextClip( int layer )
	{
		const auto s = rest.Get( layer );
		if( s.serial == 0 || !s.playing || Clock::now() - s.when > std::chrono::seconds( 10 ) )
			return false;
		int cur = 0;
		while( !( s.playing >> cur & 1u ) )
			++cur;
		for( int k = 1; k < 32; ++k )
		{
			const int c = ( cur + k ) % 32;
			if( !( s.filled >> c & 1u ) || ( s.playing >> c & 1u ) )
				continue;
			expected[ layer - 1 ] = 1u << c;
			Press( "/composition/layers/" + std::to_string( layer ) + "/clips/" + std::to_string( c + 1 ) + "/connect" );
			return true;
		}
		return false;
	}
	// Clip launches go straight to Arena (pads, mouse), not through the router: a clip that starts on any layer and
	// was not started by the autopilot also counts as a touch.
	void WatchClips()
	{
		for( int l = 0; l < kLayers; ++l )
		{
			const auto s = rest.Get( l + 1 );
			if( s.serial == seen[ l ] )
				continue;
			const bool first = seen[ l ] == 0;
			seen[ l ]        = s.serial;
			const unsigned started = s.playing & ~lastPlaying[ l ];
			lastPlaying[ l ]       = s.playing;
			if( first || !started )
				continue;
			if( started & ~expected[ l ] && Clock::now() > autoOnAt + std::chrono::seconds( 5 ) )// older news right after switching on
				lastTouch = Clock::now();
			expected[ l ] &= ~started;
		}
	}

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
	// Phase 5 state
	std::array< float, kLayers > scrub;
	std::array< std::array< bool, 4 >, kLayers > fxHeld, fxLatched;
	std::array< std::array< bool, 4 >, 4 > gfxHeld, gfxLatched;
	bool gfxHeldBy[ 2 ][ 4 ]   = {};
	float lastAmt[ 2 ][ 4 ]    = { { -1, -1, -1, -1 }, { -1, -1, -1, -1 } };
	float shiftTempoPrev[ 2 ]  = { -1.0f, -1.0f };
	bool layerHidden[ kLayers ] = {};
	bool groupHidden[ 4 ]       = {};
	bool bursting[ 2 ] = {}, frozen[ 2 ] = {};
	int burstLayer[ 2 ] = { 1, 2 }, freezeLayer[ 2 ] = { 1, 2 };
	Clock::time_point dropUntil[ 2 ] = {};
	int deckSteps = 0, deckPresses = 0;
	static constexpr float kHueFlick = 0.125f;// one flick of the jog ring = 1/8 of the colour circle
	int spinSum[ 2 ]         = { 0, 0 };
	int glideLayer[ 2 ]      = { 1, 2 };
	float glide[ 2 ]         = { 0.0f, 0.0f };
	Clock::time_point spinLast[ 2 ], spinStep[ 2 ], lastUpdate5;
	Clock::time_point lastDeckClick = {}, lastDeckSwitch = {};
	std::shared_ptr< ParamOption > pAll[ 3 ];
	int sentAll[ 3 ]          = {};
	Clock::time_point lastAll = {};
	// Autopilot state
	std::shared_ptr< ParamOption > pEvery, pDo;
	std::shared_ptr< ParamRange > pIdle;
	unsigned int autoIndex = 0;
	int autoState          = 0;// 0 off, 1 waits for idle, 2 drives, 3 drives without clip changes (no web server)
	int bars = 0, phrases = 0;
	float lastPhase             = 0.0f;
	std::shared_ptr< ParamOption > pTouch;
	bool autoWasOn = false;
	Clock::time_point autoOnAt = {};
	Clock::time_point lastTouch = Clock::now(), lastBar = Clock::now(), lastMoving = {}, lastDrift = {};
	unsigned seen[ kLayers ] = {}, lastPlaying[ kLayers ] = {}, expected[ kLayers ] = {};
	kz::ArenaRest rest;
	// djay state
	std::shared_ptr< ParamOption > pDjay;
	std::shared_ptr< ParamRange > pDjayAmt;
	kz::Djay djay;
	std::string djayText, djayType;
	int djayDeck = -1, buildLook = 2, mixLook = 3, dropHit = 0;
	float buildBar = 0.0f, dropBeat = 0.0f, flash = 0.0f, darkNow = 0.0f;
	bool newSection = false, newDrop = false;
	Clock::time_point lastDjay = Clock::now(), lastDrop = {};
};

static PluginInstance p = Effect::CreatePlugin< KosmikRouter >( {
	"KZRT",         // plugin ID, the same on Mac and Windows
	"Kosmik Router" // name in Arena's Effects
} );

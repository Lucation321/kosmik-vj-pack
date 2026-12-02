// Kosmik: one FFGL source that holds every Kosmik visual (Visual option), so every clip has the same OSC/MIDI
// addresses and one controller mapping fits every deck. Visuals, their passes, post stage and textures come from
// visuals/<theme>/manifest.json (embedded by tools/embed_shaders.py). Only the selected visual is compiled; a shader
// that fails shows a test pattern and logs the error to Arena's log instead of crashing.
#include <FFGLSDK.h>
#include <array>
#include <chrono>
#include <cstdio>
#include <fstream>
#include <map>
#include <memory>
#include <sstream>
#include <sys/stat.h>
#include "kz_gl.h"
#include "kz_drop.h"
#include "kz_settings.h"
#include "generated/textures.h"

using namespace ffglqs;
using kz::clamp01;

namespace
{
enum Knob
{
	kIntensity,
	kSpeed,
	kOrganic,
	kHue,
	kGlitch,
	kAudio,
	kKnobs
};
const char* kKnobNames[ kKnobs ] = { "Intensity", "Speed", "Organic", "Hue", "Glitch", "Audio" };
const float kScales[]            = { 1.0f, 0.75f, 0.5f, 1.0f / 3.0f };

std::string ReadFile( const std::string& path )
{
	std::ifstream f( path, std::ios::binary );
	if( !f )
		return std::string();
	std::stringstream ss;
	ss << f.rdbuf();
	return ss.str();
}

long long MTime( const std::string& path )
{
	struct stat st;
	return stat( path.c_str(), &st ) == 0 ? (long long)st.st_mtime : 0;
}

// Shader source by manifest path: from the repo in development builds (live reload), else embedded.
std::string ShaderText( const std::string& path )
{
#ifdef KOSMIK_DEV_DIR
	std::string s = ReadFile( std::string( KOSMIK_DEV_DIR ) + "/" + path );
	if( !s.empty() )
		return s;
#endif
	return kz::Embedded( path );
}
}// namespace

class Kosmik : public Source
{
public:
	Kosmik()
	{
		std::vector< ParamOption::Option > visuals;
		for( const auto& v : kzVisuals )
			visuals.push_back( { std::string( v.theme ) + ": " + v.name, (float)v.id } );
		AddParam( pVisual = ParamOption::Create( "Visual", visuals ) );
		std::vector< ParamOption::Option > scenes;
		for( int i = 0; i < 8; ++i )
			scenes.push_back( { std::to_string( i + 1 ), (float)i } );
		AddParam( pScene = ParamOption::Create( "Scene", scenes ) );
		AddParam( pLook = ParamOption::Create( "Look", { { "1", 0 }, { "2", 1 }, { "3", 2 }, { "4", 3 } } ) );
		const float* d = kzVisuals.empty() ? nullptr : kzVisuals[ 0 ].defaults;
		for( int k = 0; k < kKnobs; ++k )
			AddParam( pKnob[ k ] = Param::Create( kKnobNames[ k ], d ? d[ k ] : 0.0f ) );
		AddParam( pNext = ParamTrigger::Create( "NextScene" ) );
		AddParam( pReset = ParamTrigger::Create( "Reset" ) );
		AddParam( pNextLook = ParamTrigger::Create( "NextLook" ) );
		AddParam( pStoreLook = ParamTrigger::Create( "StoreLook" ) );
		AddParam( pFreeze = ParamBool::Create( "Freeze", false ) );
		AddParam( pScrub = Param::Create( "Scrub", 0.5f ) );
		AddParam( pLowIn = Param::Create( "LowIn", 0.0f ) );
		AddParam( pMidIn = Param::Create( "MidIn", 0.0f ) );
		AddParam( pHighIn = Param::Create( "HighIn", 0.0f ) );
		// "Global" follows the quality line in "Kosmik settings.txt" next to the plugins (one setting per computer).
		AddParam( pRes = ParamOption::Create( "Resolution", { { "Global", 0 }, { "Full", 1 }, { "75%", 2 }, { "50%", 3 }, { "33%", 4 } } ) );
		AddParam( pDebug = ParamBool::Create( "Debug", false ) );
		AddParam( pInput = Param::Create( "Input", 0.0f ) );// written by the plugin: input level, shows audio arrives
		AddParam( pFFT = ParamFFT::Create( "FFT", 512 ) );// 512 bins (47 Hz each) is plenty and 4x less to copy per clip
		AddParam( pFps = ParamRange::Create( "FPS", 0.0f, { 0.0f, 240.0f } ) );// written by the plugin: this clip's frame rate
		// The 4 stored looks, saved with the clip. Added by hand: the quickstart AddParam would give it a float default.
		pLooks = ParamText::create( "Looks", "" );
		SetParamInfo( (unsigned int)params.size(), "Looks", FF_TYPE_TEXT, "" );
		params.push_back( pLooks );
		// Beat-exact, appended after Looks (never reorder or rename). The Kosmik Router can set them for every clip.
		AddParam( pDrops = ParamOption::Create( "Drops", { { "Off", 0 }, { "Flash", 1 }, { "Next scene", 2 }, { "Flash + scene", 3 } } ) );
		AddParam( pBeat = ParamOption::Create( "Beat", { { "Audio", 0 }, { "Tempo", 1 } } ) );// Tempo = Arena's clock (Link)
		AddParam( pSnap = ParamOption::Create( "SceneOn", { { "Now", 0 }, { "Beat", 1 }, { "Bar", 2 } } ) );// when Next scene happens
		AddParam( pDropNow = ParamTrigger::Create( "DropNow" ) );// next scene at once (+ flash if Drops flashes)

		// Lyrics, appended after DropNow: the line the Lyrics visual shows (typed, or sent over OSC by tools/kosmik-lyrics).
		pText = ParamText::create( "Text", "" );
		SetParamInfo( (unsigned int)params.size(), "Text", FF_TYPE_TEXT, "" );
		params.push_back( pText );

		const std::map< std::string, std::string > display = {
			{ "NextScene", "Next scene" }, { "NextLook", "Next look" }, { "StoreLook", "Store look" },
			{ "LowIn", "Low in" }, { "SceneOn", "Scene on" }, { "DropNow", "Drop now" }, { "MidIn", "Mid in" }, { "HighIn", "High in" }
		};
		for( unsigned int i = 0; i < params.size(); ++i )
		{
			auto it = display.find( params[ i ]->GetName() );
			if( it != display.end() )
				SetParamDisplayName( i, it->second, false );
		}
		SetFragmentShader( "void main() { fragColor = vec4(0.0); }" );// unused; every pass has its own program
	}

	FFResult ProcessOpenGL( ProcessOpenGLStruct* in ) override
	{
		UpdateAudioAndTime();
		// A clip that starts (again): forget presses and drop history from before. The Router presses every clip of a layer.
		const auto now = std::chrono::steady_clock::now();
		if( now - lastFrame > std::chrono::milliseconds( 500 ) )
		{
			latch.Clear();
			scenePending = false;
			drops        = kz::DropDetector();
			flash        = 0.0f;
		}
		lastFrame = now;
		const int vi = VisualIndex();
		HotReload( vi );
		UpdateState( vi );
		RenderAll( vi, in );
		consumeAllTrigger();
		return FF_SUCCESS;
	}

	void Clean() override
	{
		for( auto& v : gl )
			v.second.reset();
		gl.clear();
		posts.clear();
		for( auto& t : textures )
			glDeleteTextures( 1, &t.second );
		textures.clear();
		if( textTex )
			glDeleteTextures( 1, &textTex );
		textTex = 0;
		testPattern.Release();
		flashProg.Release();
		copy.Release();
		meters.Release();
	}

	FFResult SetFloatParameter( unsigned int index, float value ) override
	{
		if( index < params.size() && params[ index ]->GetType() == FF_TYPE_EVENT )
			latch.Note( index, value );
		return Source::SetFloatParameter( index, value );
	}

	void SetSampleRate( unsigned int sampleRate ) override
	{
		sampleRateSeen = (int)sampleRate;
		Source::SetSampleRate( sampleRate );
	}

private:
	struct PassGL
	{
		kz::Program prog;
		std::array< kz::Target, 2 > tgt;
	};
	struct VisualGL
	{
		std::vector< std::unique_ptr< PassGL > > passes;
		bool broken = false;
		std::map< std::string, long long > mtimes;
	};

	int VisualIndex() const
	{
		const int n = (int)kzVisuals.size();
		const int v = (int)std::lround( pVisual->GetRealValue() );
		return n == 0 ? -1 : std::max( 0, std::min( n - 1, v ) );
	}

	unsigned int IndexOf( const std::string& name ) const
	{
		for( unsigned int i = 0; i < params.size(); ++i )
			if( params[ i ]->GetName() == name )
				return i;
		return 0;
	}

	bool Fired( const std::shared_ptr< ParamTrigger >& p )
	{
		const bool latched = latch.Take( IndexOf( p->GetName() ) );
		return latched || p->GetValue() > 0.5f;
	}

	void Push( const std::shared_ptr< Param >& p, float v )
	{
		p->SetValue( v );
		RaiseParamEvent( IndexOf( p->GetName() ), FF_EVENT_FLAG_VALUE );
	}

	// ---------- looks: 4 knob sets per clip, stored in the Looks text param ----------
	std::array< std::array< float, kKnobs >, 4 > Looks( int vi ) const
	{
		std::array< std::array< float, kKnobs >, 4 > L;
		const float* d = vi >= 0 ? kzVisuals[ vi ].defaults : nullptr;
		for( int k = 0; k < kKnobs; ++k )
			L[ 0 ][ k ] = d ? d[ k ] : 0.0f;
		L[ 1 ] = L[ 0 ];// flow
		L[ 1 ][ kSpeed ]   = clamp01( L[ 0 ][ kSpeed ] + 0.2f );
		L[ 1 ][ kOrganic ] = 0.75f;
		L[ 2 ] = L[ 0 ];// drive
		L[ 2 ][ kSpeed ] = clamp01( L[ 0 ][ kSpeed ] + 0.35f );
		L[ 2 ][ kAudio ] = clamp01( L[ 0 ][ kAudio ] + 0.3f );
		L[ 2 ][ kHue ]   = std::fmod( L[ 0 ][ kHue ] + 0.33f, 1.0f );
		L[ 3 ] = L[ 0 ];// break
		L[ 3 ][ kSpeed ]   = clamp01( L[ 0 ][ kSpeed ] + 0.25f );
		L[ 3 ][ kOrganic ] = 0.1f;
		L[ 3 ][ kGlitch ]  = 0.35f;
		L[ 3 ][ kHue ]     = std::fmod( L[ 0 ][ kHue ] + 0.66f, 1.0f );
		// stored: "i s o h g a|i s o h g a|..." (a missing or broken slot keeps its default)
		std::stringstream ss( pLooks->text );
		std::string slot;
		for( int l = 0; l < 4 && std::getline( ss, slot, '|' ); ++l )
		{
			std::stringstream vs( slot );
			std::array< float, kKnobs > v;
			int k = 0;
			while( k < kKnobs && ( vs >> v[ k ] ) )
				++k;
			if( k == kKnobs )
				L[ l ] = v;
		}
		return L;
	}

	void StoreLook( int vi, int slot )
	{
		auto L = Looks( vi );
		for( int k = 0; k < kKnobs; ++k )
			L[ slot ][ k ] = pKnob[ k ]->GetValue();
		std::string s;
		char buf[ 16 ];
		for( int l = 0; l < 4; ++l )
		{
			for( int k = 0; k < kKnobs; ++k )
			{
				std::snprintf( buf, sizeof( buf ), k ? " %.3f" : "%.3f", L[ l ][ k ] );
				s += buf;
			}
			if( l < 3 )
				s += "|";
		}
		pLooks->text = s;
		RaiseParamEvent( IndexOf( "Looks" ), FF_EVENT_FLAG_VALUE );
	}

	// ---------- per frame: audio, clock, buttons, uniforms ----------
	void UpdateState( int vi )
	{
		const float dt = std::max( 0.0f, std::min( deltaTime, 0.1f ) );
		const KzVisual* V = vi >= 0 ? &kzVisuals[ vi ] : nullptr;

		// Audio bands straight from Arena's FFT bins, in dB (-80 dB = 0, -20 dB = 1), slow auto-gain per band.
		const float raw[ 3 ] = { BandLevel( 30.0f, 150.0f ), BandLevel( 150.0f, 2000.0f ), BandLevel( 2000.0f, 12000.0f ) };
		float band[ 3 ];
		bool anyData = false;
		for( int i = 0; i < 3; ++i )
		{
			anyData = anyData || raw[ i ] > 0.0f;
			peak[ i ] = std::max( raw[ i ], peak[ i ] * std::pow( 0.5f, dt / 8.0f ) );
			band[ i ] = clamp01( raw[ i ] / std::max( peak[ i ], 0.02f ) );
		}
		const float sens = pKnob[ kAudio ]->GetValue() * 2.0f;
		const float low  = clamp01( band[ 0 ] * sens + pLowIn->GetValue() );
		const float mid  = clamp01( band[ 1 ] * sens + pMidIn->GetValue() );
		const float high = clamp01( band[ 2 ] * sens + pHighIn->GetValue() );
		// Beats: from the bass, or exactly on Arena's clock (Ableton Link) with Beat = Tempo.
		const bool tempo = pBeat->GetRealValue() > 0.5f;
		const int slot   = std::min( 3, (int)( barPhase * 4.0f ) );
		const bool onBeat = slot != lastSlot;
		const bool onBar  = onBeat && slot == 0;
		lastSlot          = slot;
		sinceBeat += dt;
		if( tempo ? onBeat : band[ 0 ] > bassAvg * 1.35f + 0.08f && sinceBeat > 0.2f )
		{
			beatEnv   = 1.0f;
			sinceBeat = 0.0f;
			++beatCount;
		}
		bassAvg += ( band[ 0 ] - bassAvg ) * std::min( 1.0f, dt * 2.0f );
		beatEnv *= std::exp( -dt * 8.0f );
		const float beat = clamp01( beatEnv * sens );
		if( ++meterTick % 15 == 0 )
		{
			const float level = BandLevel( 30.0f, 12000.0f );
			if( std::fabs( level - pInput->GetValue() ) > 0.002f )
				Push( pInput, level );
		}

		// Buttons. Values pushed back so Arena (and the controller's soft takeover) see them.
		// Next scene can wait for the next beat or bar; a press just after one (0.12 s) still counts as on it.
		const int snap      = (int)std::lround( pSnap->GetRealValue() );
		const float barS    = bpm > 1.0f ? 240.0f / bpm : 2.0f;
		const float beatPos = barPhase * 4.0f - (float)slot;
		const float late    = snap == 2 ? barPhase * barS : beatPos * barS * 0.25f;
		hostStill           = onBeat ? 0.0f : hostStill + dt;// no running clock: never wait
		if( Fired( pNext ) )
			scenePending = true;
		const bool dropped = drops.Step( dt, BandLevel( 30.0f, 150.0f, true ), BandLevel( 150.0f, 12000.0f, true ) );
		const int dropMode = (int)std::lround( pDrops->GetRealValue() );
		const bool manual  = Fired( pDropNow );
		flash *= std::exp( -dt * 7.0f );
		if( ( dropped || manual ) && ( dropMode == 1 || dropMode == 3 ) )
			flash = 1.0f;
		bool sceneNext = manual || ( dropped && dropMode >= 2 );
		if( scenePending && ( snap == 0 || late < 0.12f || ( snap == 2 ? onBar : onBeat ) || hostStill > 2.5f ) )
			sceneNext = true;
		if( sceneNext )
		{
			scenePending = false;
			if( V )
				Push( pScene, (float)( ( (int)std::lround( pScene->GetRealValue() ) + 1 ) % std::max( 1, V->scenes ) ) );
		}
		if( Fired( pReset ) && V )
		{
			for( int k = 0; k < kKnobs; ++k )
				Push( pKnob[ k ], V->defaults[ k ] );
			Push( pScrub, 0.5f );
			lastScrub = 0.5f;
			scrubbed  = 0.0f;
			if( pFreeze->GetValue() > 0.5f )
				Push( pFreeze, 0.0f );
		}
		// Picking another visual loads its calm defaults (not when a composition loads: the first frame only records it).
		if( V && lastVisual >= 0 && vi != lastVisual )
		{
			for( int k = 0; k < kKnobs; ++k )
				Push( pKnob[ k ], V->defaults[ k ] );
			Push( pScene, 0.0f );
		}
		// Age = seconds since the visual or its scene last changed (uExtra.w; Liquid Crystal re-seeds and warms up on it).
		const int sceneNow = (int)std::lround( pScene->GetRealValue() );
		const bool usesText = V && UsesText( *V );
		const bool textChanged = usesText && LayoutText();// Lyrics: age counts from the last change of the text
		if( vi != lastVisual || ( sceneNow != lastScene && !usesText ) || textChanged )
			age = 0.0f;
		else
			age += dt;
		lastScene  = sceneNow;
		lastVisual = vi;
		const int look = (int)std::lround( pLook->GetRealValue() );
		if( Fired( pStoreLook ) )
			StoreLook( vi, look );
		if( Fired( pNextLook ) )
			Push( pLook, (float)( ( look + 1 ) % 4 ) );
		const int lookNow = (int)std::lround( pLook->GetRealValue() );
		if( lastLook >= 0 && lookNow != lastLook )// recall on change only (never when a composition loads)
		{
			const auto L = Looks( vi );
			for( int k = 0; k < kKnobs; ++k )
				Push( pKnob[ k ], L[ lookNow ][ k ] );
		}
		lastLook = lookNow;

		fpsTime += deltaTime;// frame rate of this clip, shown in the FPS parameter (and Arena's log in dev builds)
		if( ++fpsFrames >= 120 || fpsTime > 2.0f )
		{
			Push( pFps, fpsFrames / std::max( fpsTime, 0.001f ) );
#ifdef KOSMIK_DEV_DIR
			kz::Log( std::string( V ? V->name : "?" ) + " " + std::to_string( (int)std::lround( fpsFrames / std::max( fpsTime, 0.001f ) ) ) +
			         " fps at " + std::to_string( currentViewport.width ) + "x" + std::to_string( currentViewport.height ) );
#endif
			fpsFrames = 0;
			fpsTime   = 0.0f;
		}
		// Clock: speed-integrated so speed changes never jump; Freeze stops it, Scrub offsets it (full range = 10 s;
		// a jump over half the range is a wrap, so an endless jog wheel can go on for as long as it likes).
		const float speed = pKnob[ kSpeed ]->GetValue();
		const float rate  = ( !( pFreeze->GetValue() > 0.5f ) && V ) ? V->rate[ 0 ] + V->rate[ 1 ] * speed * speed + V->rate[ 2 ] * std::pow( speed, 5.0f ) : 0.0f;
		phase += dt * rate;
		float scrubStep = pScrub->GetValue() - lastScrub;
		lastScrub       = pScrub->GetValue();
		scrubStep -= std::round( scrubStep );
		scrubbed += scrubStep * 10.0f;
		const float t = phase + scrubbed;

		const float aspect = currentViewport.height > 0 ? (float)currentViewport.width / (float)currentViewport.height : 16.0f / 9.0f;
		const float glitch = pKnob[ kGlitch ]->GetValue(), hue = pKnob[ kHue ]->GetValue();
		u.seconds = timeNow;
		Set4( u.audio, low, mid, high, beat );
		Set4( u.ctl, pKnob[ kIntensity ]->GetValue(), speed, pKnob[ kOrganic ]->GetValue(), hue );
		Set4( u.time, t, aspect, glitch, (float)beatCount );
		Set4( u.extra, (float)std::lround( pScene->GetRealValue() ), rate, pKnob[ kAudio ]->GetValue(), age );// y = phase units per second (Acid Trails), z = Audio knob (Retro Desktop), w = age
		if( V )
		{
			const float* lk = V->look;
			if( !V->sceneLooks.empty() )                 // "scene_looks" in the manifest (Retro Cat: desktop scene opaque)
			{
				const auto& sl = V->sceneLooks[ (size_t)std::max( 0L, std::lround( pScene->GetRealValue() ) ) % V->sceneLooks.size() ];
				if( sl.size() == 4 )
					lk = sl.data();
			}
			Set4( u.look, lk[ 0 ], lk[ 1 ], lk[ 2 ], lk[ 3 ] );
		}
		Set4( u.post, glitch, timeNow, beat, hue );
		Set4( u.meters, raw[ 0 ] * 4.0f, raw[ 1 ] * 4.0f, raw[ 2 ] * 4.0f, beatEnv );
		Set4( u.host, bpm / 200.0f, barPhase, anyData ? 1.0f : 0.0f, pDebug->GetValue() > 0.5f ? 1.0f : 0.0f );
	}

	static void Set4( float* d, float a, float b, float c, float e )
	{
		d[ 0 ] = a;
		d[ 1 ] = b;
		d[ 2 ] = c;
		d[ 3 ] = e;
	}

	// loud = may go above 1 (drop detection must still see a difference when the music is loud)
	float BandLevel( float fromHz, float toHz, bool loud = false ) const
	{
		const auto& bins = pFFT->fftData;
		if( bins.empty() )
			return 0.0f;
		const float nyquist = ( sampleRateSeen > 0 ? (float)sampleRateSeen : 48000.0f ) * 0.5f;
		const size_t a      = (size_t)std::max( 1.0f, fromHz / nyquist * (float)bins.size() );
		const size_t b      = std::min( bins.size(), (size_t)( toHz / nyquist * (float)bins.size() ) + 1 );
		float mx            = 0.0f;
		for( size_t i = a; i < b; ++i )
			mx = std::max( mx, bins[ i ] );
		const float l = ( 20.0f * std::log10( std::max( mx, 1e-6f ) ) + 80.0f ) / 60.0f;
		return loud ? std::max( 0.0f, l ) : clamp01( l );
	}

	// ---------- text (Lyrics) ----------
	static bool UsesText( const KzVisual& V )
	{
		for( const auto& P : V.passes )
			for( const auto& i : P.inputs )
				if( i == "text" )
					return true;
		return false;
	}

	// UTF-8 -> Latin-1 codes (the atlas' 224 characters); anything else is left out.
	static std::string Latin1( const std::string& t )
	{
		std::string out;
		for( size_t i = 0; i < t.size(); )
		{
			const unsigned char c = (unsigned char)t[ i ];
			const int len         = c < 0x80 ? 1 : c >= 0xF0 ? 4 : c >= 0xE0 ? 3 : c >= 0xC0 ? 2 : 1;
			if( len == 1 && c < 0x80 )
				out += c < 32 ? ' ' : (char)c;
			else if( len == 2 && c <= 0xC3 && i + 1 < t.size() )
				out += (char)( ( ( c & 0x1F ) << 6 ) | ( (unsigned char)t[ i + 1 ] & 0x3F ) );
			i += (size_t)len;
		}
		return out;
	}

	// Wraps the Text parameter into up to 4 lines of 32 characters when it changed (true); the old lines become "previous".
	bool LayoutText()
	{
		if( pText->text == shownText )
			return false;
		shownText = pText->text;
		for( int i = 0; i < 4 * kTextW * 4; ++i )
		{
			textPx[ 4 * kTextW * 4 + i ] = textPx[ i ];
			textPx[ i ]                  = 0;
		}
		std::vector< std::string > words;
		std::stringstream ss( Latin1( shownText ) );
		for( std::string w; ss >> w; )
			words.push_back( w.substr( 0, kTextW - 1 ) );
		size_t total = 0;
		for( const auto& w : words )
			total += w.size() + 1;
		// Fewest lines of about 16 characters, so the type is big and the lines are about equally long.
		const size_t want = total <= 18 ? 1 : total <= 40 ? 2 : total <= 66 ? 3 : 4;
		const size_t width = std::min( (size_t)kTextW - 1, total / want + 4 );
		int row = 0, wordNo = 0;
		size_t x = 0;
		for( const auto& w : words )
		{
			if( x > 0 && x + 1 + w.size() > ( row < 3 ? width : (size_t)kTextW - 1 ) )
			{
				if( ++row > 3 )
					break;
				x = 0;
			}
			if( x > 0 )
				PutChar( row, x++, ' ', wordNo );
			for( char c : w )
				PutChar( row, x++, c, wordNo );
			++wordNo;
		}
		textDirty = true;
		return true;
	}

	void PutChar( int row, size_t x, char c, int wordNo )
	{
		unsigned char* px = &textPx[ ( (size_t)row * kTextW + x ) * 4 ];
		px[ 0 ]           = (unsigned char)c;
		px[ 1 ]           = (unsigned char)std::min( wordNo, 255 );
	}

	GLuint TextTexture()
	{
		if( !textTex )
		{
			glGenTextures( 1, &textTex );
			textDirty = true;
		}
		if( textDirty )
		{
			glBindTexture( GL_TEXTURE_2D, textTex );
			glTexImage2D( GL_TEXTURE_2D, 0, GL_RGBA8, kTextW, kTextH, 0, GL_RGBA, GL_UNSIGNED_BYTE, textPx.data() );
			glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST );
			glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST );
			glBindTexture( GL_TEXTURE_2D, 0 );
			textDirty = false;
		}
		return textTex;
	}

	// ---------- shaders ----------
	bool BuildProgram( kz::Program& p, const std::string& path, const std::string& label )
	{
		const std::string src = ShaderText( path );
		std::string err       = src.empty() ? "file not found" : "";
		if( !src.empty() && p.Build( src, err ) )
			return true;
		kz::Log( label + " (" + path + ") failed, showing the test pattern: " + err );
		return false;
	}

	VisualGL& Visual( int vi )
	{
		auto& slot = gl[ vi ];
		if( slot )
			return *slot;
		slot.reset( new VisualGL );
		const KzVisual& V = kzVisuals[ vi ];
		const std::string label = std::string( V.theme ) + " " + V.name;
		for( const auto& pass : V.passes )
		{
			std::unique_ptr< PassGL > pg( new PassGL );
			if( !BuildProgram( pg->prog, pass.shader, label ) )
				slot->broken = true;
			slot->mtimes[ pass.shader ] = DevMTime( pass.shader );
			slot->passes.push_back( std::move( pg ) );
		}
		if( V.post[ 0 ] )
			slot->mtimes[ V.post ] = DevMTime( V.post );
		return *slot;
	}

	kz::Program* Post( const std::string& path )
	{
		if( path.empty() )
			return Builtin( copy, kGlsl_kz_copy, "copy" );
		auto& slot = posts[ path ];
		if( !slot )
		{
			slot.reset( new kz::Program );
			BuildProgram( *slot, path, "post stage" );
		}
		return slot->Ready() ? slot.get() : Builtin( copy, kGlsl_kz_copy, "copy" );
	}

	kz::Program* Builtin( kz::Program& p, const char* src, const char* name )
	{
		if( !p.Ready() )
		{
			std::string err;
			if( !p.Build( src, err ) )
			{
				kz::Log( std::string( "built-in " ) + name + " failed: " + err );
				return nullptr;
			}
		}
		return &p;
	}

	GLuint Texture( const std::string& name )
	{
		auto it = textures.find( name );
		if( it != textures.end() )
			return it->second;
		GLuint id = 0;
		for( const auto& t : kzTextures )
			if( name == t.name && t.data )
				id = kz::UploadTexture( t );
		if( !id )
			kz::Log( "texture " + name + " is not embedded" );
		textures[ name ] = id;
		return id;
	}

	long long DevMTime( const std::string& path ) const
	{
#ifdef KOSMIK_DEV_DIR
		return MTime( std::string( KOSMIK_DEV_DIR ) + "/" + path );
#else
		(void)path;
		return 0;
#endif
	}

	// Development builds: recompile the current visual (and its post stage) when one of its files changes.
	void HotReload( int vi )
	{
#ifdef KOSMIK_DEV_DIR
		if( vi < 0 || ++reloadTick % 30 != 0 )
			return;
		auto it = gl.find( vi );
		if( it == gl.end() || !it->second )
			return;
		for( const auto& m : it->second->mtimes )
			if( DevMTime( m.first ) != m.second )
			{
				kz::Log( "reloading " + std::string( kzVisuals[ vi ].name ) + " (" + m.first + " changed)" );
				posts.erase( kzVisuals[ vi ].post );
				it->second.reset();
				return;
			}
#else
		(void)vi;
#endif
	}

	// ---------- render: passes into our targets, then the post stage into Arena's framebuffer ----------
	void RenderAll( int vi, ProcessOpenGLStruct* in )
	{
		const int W = std::max( 1, (int)currentViewport.width ), H = std::max( 1, (int)currentViewport.height );
		const GLuint host = in ? in->HostFBO : 0;
		VisualGL* vg = vi >= 0 ? &Visual( vi ) : nullptr;
		if( !vg || vg->broken )
		{
			glBindFramebuffer( GL_FRAMEBUFFER, host );
			glViewport( currentViewport.x, currentViewport.y, W, H );
			if( kz::Program* tp = Builtin( testPattern, kGlsl_kz_testpattern, "test pattern" ) )
			{
				glUseProgram( tp->Id() );
				u.Apply( *tp, W, H );
				quad.Draw();
			}
			glUseProgram( 0 );
			return;
		}
		const KzVisual& V = kzVisuals[ vi ];
		const int res     = std::max( 0, std::min( 4, (int)std::lround( pRes->GetRealValue() ) ) );
		const float scale = res == 0 ? kz::SettingsFile::Get().Current().scale : kScales[ res - 1 ];
		const size_t n = vg->passes.size();
		// Direct path: one full-size pass, no feedback, and a post stage that is a plain copy at Glitch 0
		// (manifest "clean_post": true) -> draw the visual straight into Arena's framebuffer (saves a pass per clip).
		const bool direct = n == 1 && scale == 1.0f && V.passes[ 0 ].scale == 1.0f && !V.passes[ 0 ].feedback &&
		                    V.cleanPost && u.post[ 0 ] < 0.001f;
		std::vector< bool > done( n, false );
		auto output = [&]( size_t k ) -> kz::Input {
			const PassGL& p        = *vg->passes[ k ];
			const bool fb          = V.passes[ k ].feedback;
			const kz::Target& t    = fb ? p.tgt[ done[ k ] ? cur : 1 - cur ] : p.tgt[ 0 ];
			return { t.tex, std::max( t.w, 1 ), std::max( t.h, 1 ) };
		};
		for( size_t k = 0; k < n; ++k )
		{
			const KzPass& P = V.passes[ k ];
			PassGL& pg      = *vg->passes[ k ];
			const int w = std::max( 1, (int)std::lround( W * scale * P.scale ) ), h = std::max( 1, (int)std::lround( H * scale * P.scale ) );
			kz::Target& tg = pg.tgt[ P.feedback ? cur : 0 ];
			if( !direct && ( !tg.Ensure( w, h, P.hdr ) || ( P.feedback && !pg.tgt[ 1 - cur ].Ensure( w, h, P.hdr ) ) ) )
				return;
			std::vector< std::string > names = P.inputs;
			if( names.empty() && P.feedback )
				names.push_back( "self" );
			if( names.empty() && k > 0 )
				names.push_back( "pass:" + std::to_string( k - 1 ) );
			std::vector< kz::Input > ins;
			for( const auto& nm : names )
			{
				if( nm == "self" )
					ins.push_back( { pg.tgt[ 1 - cur ].tex, w, h } );
				else if( nm.compare( 0, 5, "pass:" ) == 0 )
					ins.push_back( output( std::min( n - 1, (size_t)std::atoi( nm.c_str() + 5 ) ) ) );
				else if( nm == "text" )
					ins.push_back( { TextTexture(), kTextW, kTextH } );
				else if( nm.compare( 0, 4, "tex:" ) == 0 )
				{
					// "tex:name_#" = one texture per scene: # is the scene number (falls back to 0 if missing)
					std::string tn   = nm.substr( 4 );
					const size_t hp = tn.find( '#' );
					if( hp != std::string::npos )
					{
						const int sc        = (int)std::lround( pScene->GetRealValue() );
						std::string perScene = tn;
						perScene.replace( hp, 1, std::to_string( sc ) );
						bool found = false;
						for( const auto& t : kzTextures )
							found = found || perScene == t.name;
						tn.replace( hp, 1, found ? std::to_string( sc ) : "0" );
					}
					int tw = 1, th = 1;
					for( const auto& t : kzTextures )
						if( tn == t.name )
							tw = t.w, th = t.h;
					ins.push_back( { Texture( tn ), tw, th } );
				}
			}
			glBindFramebuffer( GL_FRAMEBUFFER, direct ? host : tg.fbo );
			if( direct )
				glViewport( currentViewport.x, currentViewport.y, W, H );
			else
				glViewport( 0, 0, w, h );
			glUseProgram( pg.prog.Id() );
			u.Apply( pg.prog, w, h );
			kz::BindInputs( pg.prog, ins );
			quad.Draw();
			kz::UnbindInputs( ins.size() );
			done[ k ] = true;
		}
		if( direct )
		{
			DrawMeters( W, H );
			glUseProgram( 0 );
			return;
		}
		const kz::Input last = output( n - 1 );
		bool anyFeedback     = false;
		for( const auto& P : V.passes )
			anyFeedback = anyFeedback || P.feedback;
		if( anyFeedback )
			cur = 1 - cur;

		glBindFramebuffer( GL_FRAMEBUFFER, host );
		glViewport( currentViewport.x, currentViewport.y, W, H );
		if( kz::Program* post = Post( V.post ) )
		{
			glUseProgram( post->Id() );
			u.Apply( *post, W, H );
			kz::BindInputs( *post, { last } );
			quad.Draw();
			kz::UnbindInputs( 1 );
		}
		DrawMeters( W, H );
		glUseProgram( 0 );
	}

	void DrawMeters( int W, int H )
	{
		DrawFlash( W, H );
		if( pDebug->GetValue() > 0.5f )
			if( kz::Program* m = Builtin( meters, kGlsl_kz_meters, "meters" ) )
			{
				glEnable( GL_BLEND );
				glBlendFunc( GL_ONE, GL_ONE_MINUS_SRC_ALPHA );
				glUseProgram( m->Id() );
				u.Apply( *m, W, H );
				quad.Draw();
				glDisable( GL_BLEND );
			}
	}

	// Drop flash: the picture gets up to 4x brighter (black stays black) plus a little white, gone after ~0.5 s.
	void DrawFlash( int W, int H )
	{
		if( flash < 0.02f )
			return;
		kz::Program* f = Builtin( flashProg, kGlsl_kz_flash, "flash" );
		if( !f )
			return;
		const float keep = u.meters[ 0 ];
		glEnable( GL_BLEND );
		glUseProgram( f->Id() );
		u.meters[ 0 ] = flash;
		u.Apply( *f, W, H );
		glBlendFuncSeparate( GL_DST_COLOR, GL_ONE, GL_ZERO, GL_ONE );
		quad.Draw();
		quad.Draw();
		u.meters[ 0 ] = flash * 0.25f;
		u.Apply( *f, W, H );
		glBlendFunc( GL_ONE, GL_ONE );
		quad.Draw();
		u.meters[ 0 ] = keep;
		glDisable( GL_BLEND );
	}

	std::shared_ptr< ParamOption > pVisual, pScene, pLook, pRes, pDrops, pBeat, pSnap;
	std::shared_ptr< Param > pKnob[ kKnobs ], pScrub, pLowIn, pMidIn, pHighIn, pInput;
	std::shared_ptr< ParamTrigger > pNext, pReset, pNextLook, pStoreLook, pDropNow;
	std::shared_ptr< ParamBool > pFreeze, pDebug;
	std::shared_ptr< ParamText > pLooks, pText;
	std::shared_ptr< ParamFFT > pFFT;
	std::shared_ptr< ParamRange > pFps;

	std::map< int, std::unique_ptr< VisualGL > > gl;
	std::map< std::string, std::unique_ptr< kz::Program > > posts;
	std::map< std::string, GLuint > textures;
	kz::Program testPattern, copy, meters, flashProg;
	static const int kTextW = 32, kTextH = 8;
	std::array< unsigned char, kTextW * kTextH * 4 > textPx = {};
	std::string shownText;
	GLuint textTex = 0;
	bool textDirty = false;
	kz::Uniforms u;
	kz::Latch latch;
	int cur = 0;
	kz::DropDetector drops;
	std::chrono::steady_clock::time_point lastFrame = {};
	float flash = 0.0f, hostStill = 0.0f;
	bool scenePending = false;
	int lastSlot      = 0;

	float fpsTime = 0.0f;
	int fpsFrames = 0;
	float age = 0.0f, phase = 0.0f, beatEnv = 0.0f, bassAvg = 0.0f, sinceBeat = 1.0f;
	float lastScrub = 0.5f, scrubbed = 0.0f;
	float peak[ 3 ] = { 0.02f, 0.02f, 0.02f };
	int beatCount = 0, reloadTick = 0, meterTick = 0, lastLook = -1, lastVisual = -1, lastScene = -1, sampleRateSeen = 0;
};

static PluginInstance p = Source::CreatePlugin< Kosmik >( {
	"KZMK",  // plugin ID, the same on Mac and Windows so compositions work on both
	"Kosmik" // name in Arena's Sources; OSC addresses use "kosmik"
} );

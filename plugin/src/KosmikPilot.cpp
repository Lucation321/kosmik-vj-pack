// Kosmik Pilot: the Phase 1 test plugin. One visual (Tunnel), every kind of parameter we plan to use, our own
// audio bands from Arena's FFT, beat info from Arena, and live shader reload in development builds.
#include <FFGLSDK.h>
#include <algorithm>
#include <cmath>
#include <fstream>
#include <map>
#include <sstream>
#include <string>
#include <sys/stat.h>
#include "generated/shaders.h"

using namespace ffglqs;

namespace
{
float clamp01( float v )
{
	return std::max( 0.0f, std::min( 1.0f, v ) );
}
}// namespace

class KosmikPilot : public Source
{
public:
	KosmikPilot()
	{
		AddParam( pIntensity = Param::Create( "Intensity", 0.7f ) );
		AddParam( pSpeed = Param::Create( "Speed", 0.3f ) );
		AddParam( pOrganic = Param::Create( "Organic", 0.3f ) );
		AddParam( pHue = Param::Create( "Hue", 0.0f ) );
		AddParam( pGlitch = Param::Create( "Glitch", 0.0f ) );
		AddParam( pAudio = Param::Create( "Audio", 0.5f ) );
		AddParam( pScene = ParamOption::Create( "Scene", { { "1", 0 }, { "2", 1 }, { "3", 2 }, { "4", 3 } } ) );
		AddParam( pNext = ParamTrigger::Create( "NextScene" ) );
		AddParam( pReset = ParamTrigger::Create( "Reset" ) );
		AddParam( pFreeze = ParamBool::Create( "Freeze", false ) );
		AddParam( pScrub = Param::Create( "Scrub", 0.5f ) );
		AddParam( pLowIn = Param::Create( "LowIn", 0.0f ) );
		AddParam( pMidIn = Param::Create( "MidIn", 0.0f ) );
		AddParam( pHighIn = Param::Create( "HighIn", 0.0f ) );
		AddParam( pDebug = ParamBool::Create( "Debug", false ) );
		AddParam( pInput = Param::Create( "Input", 0.0f ) );// written by the plugin: raw input level, shows audio arrives
		AddParam( pFFT = ParamFFT::Create( "FFT" ) );

		const std::map< std::string, std::string > display = {
			{ "NextScene", "Next scene" }, { "LowIn", "Low in" }, { "MidIn", "Mid in" }, { "HighIn", "High in" }
		};
		for( unsigned int i = 0; i < params.size(); ++i )
		{
			auto it = display.find( params[ i ]->GetName() );
			if( it != display.end() )
				SetParamDisplayName( i, it->second, false );
		}

		lastGoodBase = std::string( kGlsl_prelude ) + kShader_classic_tunnel + kGlsl_main;
		SetFragmentShader( lastGoodBase );
	}

	FFResult ProcessOpenGL( ProcessOpenGLStruct* inputTextures ) override
	{
		HotReload();
		return Source::ProcessOpenGL( inputTextures );
	}

	void Update() override
	{
		const float dt = std::max( 0.0f, std::min( deltaTime, 0.1f ) );

		// Our own bands from Arena's FFT, with a slow auto-gain per band (like the TouchDesigner rig).
		// Bands straight from Arena's FFT bins (linear magnitudes, 0 Hz .. sampleRate/2), in dB mapped to 0-1:
		// -80 dB = 0, -20 dB = 1. (The SDK's Audio helper returns 0 unless its gain is set, so we don't use it.)
		const float raw[ 3 ] = { BandLevel( 30.0f, 150.0f ), BandLevel( 150.0f, 2000.0f ), BandLevel( 2000.0f, 12000.0f ) };
		float band[ 3 ];
		bool anyData = false;
		for( int i = 0; i < 3; ++i )
		{
			if( raw[ i ] > 0.0f )
				anyData = true;
			peak[ i ] = std::max( raw[ i ], peak[ i ] * std::pow( 0.5f, dt / 8.0f ) );
			band[ i ] = clamp01( raw[ i ] / std::max( peak[ i ], 0.02f ) );
		}
		const float sens = pAudio->GetValue() * 2.0f;
		const float low  = clamp01( band[ 0 ] * sens + pLowIn->GetValue() );
		const float mid  = clamp01( band[ 1 ] * sens + pMidIn->GetValue() );
		const float high = clamp01( band[ 2 ] * sens + pHighIn->GetValue() );

		// Beat: bass onset over its running average, at most every 0.2 s.
		sinceBeat += dt;
		if( band[ 0 ] > bassAvg * 1.35f + 0.08f && sinceBeat > 0.2f )
		{
			beatEnv   = 1.0f;
			sinceBeat = 0.0f;
			++beatCount;
		}
		bassAvg += ( band[ 0 ] - bassAvg ) * std::min( 1.0f, dt * 2.0f );
		beatEnv *= std::exp( -dt * 8.0f );
		const float beat = clamp01( beatEnv * sens );
		if( ++meterTick % 6 == 0 )
		{
			const float level = BandLevel( 30.0f, 12000.0f );
			if( std::fabs( level - pInput->GetValue() ) > 0.002f )
			{
				pInput->SetValue( level );
				RaiseParamEvent( IndexOf( "Input" ), FF_EVENT_FLAG_VALUE );
			}
#ifdef KOSMIK_DEV_DIR
			if( ++diagTick % 20 == 0 )// dev builds: raw FFT numbers from Arena, about every 2 s
			{
				float mx = 0.0f;
				for( float v : pFFT->fftData )
					mx = std::max( mx, v );
				FFGLLog::LogToHost( ( "Kosmik: fft bins=" + std::to_string( pFFT->fftData.size() ) + " max=" + std::to_string( mx ) +
				                      " low=" + std::to_string( raw[ 0 ] ) + " mid=" + std::to_string( raw[ 1 ] ) + " high=" + std::to_string( raw[ 2 ] ) +
				                      " sr=" + std::to_string( sampleRateSeen ) ).c_str() );
			}
#endif
			if( !loggedFFT && anyData )
			{
				loggedFFT = true;
				FFGLLog::LogToHost( ( "Kosmik: FFT data arriving, bins=" + std::to_string( pFFT->fftData.size() ) ).c_str() );
			}
		}

		// Time: speed-integrated, so speed changes never jump. Freeze stops it, Scrub offsets it.
		const float speed = pSpeed->GetValue();
		if( !( pFreeze->GetValue() > 0.5f ) )
			phase += dt * ( 0.05f + 2.0f * speed * speed );
		const float t = phase + ( pScrub->GetValue() - 0.5f ) * 10.0f;

		// Buttons: next scene and reset push their new values back to Arena (test T3).
		if( pNext->GetValue() > 0.5f )
		{
			const int sceneIdx = ( (int)std::lround( pScene->GetRealValue() ) + 1 ) % 4;
			pScene->SetValue( (float)sceneIdx );
			RaiseParamEvent( IndexOf( "Scene" ), FF_EVENT_FLAG_VALUE );
		}
		if( pReset->GetValue() > 0.5f )
		{
			phase = 0.0f;
			const std::pair< std::shared_ptr< Param >, float > defaults[] = {
				{ pIntensity, 0.7f }, { pSpeed, 0.3f }, { pOrganic, 0.3f }, { pHue, 0.0f }, { pGlitch, 0.0f }, { pScrub, 0.5f }
			};
			for( auto& d : defaults )
			{
				d.first->SetValue( d.second );
				RaiseParamEvent( IndexOf( d.first->GetName() ), FF_EVENT_FLAG_VALUE );
			}
		}

		const float aspect = currentViewport.height > 0 ? (float)currentViewport.width / (float)currentViewport.height : 16.0f / 9.0f;
		shader.Set( "uAudio", low, mid, high, beat );
		shader.Set( "uCtl", pIntensity->GetValue(), speed, pOrganic->GetValue(), pHue->GetValue() );
		shader.Set( "uTime", t, aspect, pGlitch->GetValue(), (float)beatCount );
		shader.Set( "uExtra", (float)std::lround( pScene->GetRealValue() ), 0.0f, 0.0f, 0.0f );
		shader.Set( "uMeters", raw[ 0 ] * 4.0f, raw[ 1 ] * 4.0f, raw[ 2 ] * 4.0f, beatEnv );
		shader.Set( "uHost", bpm / 200.0f, barPhase, anyData ? 1.0f : 0.0f, pDebug->GetValue() > 0.5f ? 1.0f : 0.0f );
	}

	void SetSampleRate( unsigned int sampleRate ) override
	{
		sampleRateSeen = (int)sampleRate;
		Source::SetSampleRate( sampleRate );
	}

private:
	// Loudest bin between two frequencies, in dB, mapped -80 dB -> 0 and -20 dB -> 1.
	float BandLevel( float fromHz, float toHz ) const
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
		const float db = 20.0f * std::log10( std::max( mx, 1e-6f ) );
		return clamp01( ( db + 80.0f ) / 60.0f );
	}

	unsigned int IndexOf( const std::string& name ) const
	{
		for( unsigned int i = 0; i < params.size(); ++i )
			if( params[ i ]->GetName() == name )
				return i;
		return 0;
	}

	// Development builds only: reload visuals/classic/tunnel.frag when the file changes, keep the last good shader
	// if the new one doesn't compile.
	void HotReload()
	{
#ifdef KOSMIK_DEV_DIR
		if( ++reloadTick % 30 != 0 )
			return;
		const std::string path = std::string( KOSMIK_DEV_DIR ) + "/classic/tunnel.frag";
		struct stat st;
		if( stat( path.c_str(), &st ) != 0 )
			return;
		const long long mtime = (long long)st.st_mtime;
		if( lastMtime == 0 )
		{
			lastMtime = mtime;
			return;
		}
		if( mtime == lastMtime )
			return;
		lastMtime = mtime;
		std::ifstream f( path );
		std::stringstream ss;
		ss << f.rdbuf();
		const std::string base = std::string( kGlsl_prelude ) + ss.str() + kGlsl_main;
		shader.FreeGLResources();
		if( shader.Compile( vertexShaderCode, CreateFragmentShader( base ) ) )
		{
			lastGoodBase = base;
			FFGLLog::LogToHost( "Kosmik: reloaded classic/tunnel.frag" );
		}
		else
		{
			FFGLLog::LogToHost( "Kosmik: classic/tunnel.frag failed to compile, keeping the last good shader" );
			shader.Compile( vertexShaderCode, CreateFragmentShader( lastGoodBase ) );
		}
#endif
	}

	std::shared_ptr< Param > pIntensity, pSpeed, pOrganic, pHue, pGlitch, pAudio, pScrub, pLowIn, pMidIn, pHighIn, pInput;
	std::shared_ptr< ParamOption > pScene;
	std::shared_ptr< ParamTrigger > pNext, pReset;
	std::shared_ptr< ParamBool > pFreeze, pDebug;
	std::shared_ptr< ParamFFT > pFFT;

	float phase = 0.0f, beatEnv = 0.0f, bassAvg = 0.0f, sinceBeat = 1.0f;
	float peak[ 3 ] = { 0.02f, 0.02f, 0.02f };
	int beatCount  = 0;
	int reloadTick = 0;
	int meterTick  = 0;
	bool loggedFFT = false;
	int diagTick   = 0;
	int sampleRateSeen = 0;
	long long lastMtime = 0;
	std::string lastGoodBase;
};

static PluginInstance p = Source::CreatePlugin< KosmikPilot >( {
	"KZPT",        // plugin ID, the same on Mac and Windows so compositions work on both
	"Kosmik Pilot" // name in Arena's Sources
} );

// Kosmik FX: people on screen. An effect for a camera clip (with Arena's Background Removal before it): the shape of
// the dancers becomes a neon outline, trails, a hole in the logo, a night sky, liquid metal or light rays.
// Shaders: visuals/fx (background -> mask -> blur -> trails -> crowd). Parameters are append-only.
#include <FFGLSDK.h>
#include <array>
#include <chrono>
#include <fstream>
#include <map>
#include <memory>
#include <sstream>
#include "kz_gl.h"
#include "generated/texture_logo.h"

using namespace ffglqs;
using kz::clamp01;

class KosmikFX : public Effect
{
public:
	KosmikFX()
	{
		AddParam( pStyle = ParamOption::Create( "Style", { { "Outline", 0 }, { "Trails", 1 }, { "Logo behind", 2 }, { "Stars", 3 }, { "Liquid", 4 }, { "Rays", 5 } } ) );
		AddParam( pIntensity = Param::Create( "Intensity", 0.7f ) );
		AddParam( pSpeed = Param::Create( "Speed", 0.3f ) );
		AddParam( pOrganic = Param::Create( "Organic", 0.2f ) );
		AddParam( pHue = Param::Create( "Hue", 0.0f ) );
		AddParam( pGlitch = Param::Create( "Glitch", 0.0f ) );
		AddParam( pAudio = Param::Create( "Audio", 0.4f ) );
		// Where the people are: the picture's transparency (Background Removal), bright parts, or what moves.
		AddParam( pMask = ParamOption::Create( "Mask", { { "Transparency", 0 }, { "Bright", 1 }, { "Motion", 2 } } ) );
		AddParam( pThreshold = Param::Create( "Threshold", 0.4f ) );
		AddParam( pSoft = Param::Create( "Softness", 0.2f ) );
		AddParam( pPicture = Param::Create( "Picture", 0.0f ) );  // how much of the camera picture stays
		AddParam( pBackdrop = Param::Create( "Backdrop", 0.0f ) );// 1 = black behind it instead of see-through
		AddParam( pNext = ParamTrigger::Create( "NextStyle" ) );
		AddParam( pFFT = ParamFFT::Create( "FFT", 512 ) );
		SetFragmentShader( "void main() { fragColor = texture(inputTexture, i_uv); }" );// unused
	}

	FFResult ProcessOpenGL( ProcessOpenGLStruct* in ) override
	{
		UpdateAudioAndTime();
		if( !in || in->numInputTextures < 1 || !in->inputTextures[ 0 ] )
			return FF_FAIL;
		const FFGLTextureStruct& tex = *in->inputTextures[ 0 ];
		if( latch.Take( 12 ) )
		{
			pStyle->SetValue( (float)( ( Option( pStyle, 5 ) + 1 ) % 6 ) );
			RaiseParamEvent( 0, FF_EVENT_FLAG_VALUE );
		}
		const auto now = std::chrono::steady_clock::now();
		const int mask = Option( pMask, 2 );
		if( now - lastFrame > std::chrono::milliseconds( 500 ) || mask != lastMask )
			age = 0.0f;// starts (again): learn the room and drop old trails
		else
			age += deltaTime;
		lastFrame = now;
		lastMask  = mask;

		const int W = std::max( 1, (int)currentViewport.width ), H = std::max( 1, (int)currentViewport.height );
		Update( W, H, mask );
		Render( { tex.Handle, (int)std::max( 1u, tex.Width ), (int)std::max( 1u, tex.Height ) }, W, H, in->HostFBO );
		consumeAllTrigger();
		return FF_SUCCESS;
	}

	void Clean() override
	{
		for( auto& p : programs )
			p.second.reset();
		programs.clear();
		for( auto* t : { &room, &key, &trail } )
			for( auto& x : *t )
				x.Release();
		blurA.Release();
		blurB.Release();
		copy.Release();
		if( logo )
			glDeleteTextures( 1, &logo );
		logo = 0;
	}

	FFResult SetFloatParameter( unsigned int index, float value ) override
	{
		if( index < params.size() && params[ index ]->GetType() == FF_TYPE_EVENT )
			latch.Note( index, value );
		return Effect::SetFloatParameter( index, value );
	}

	void SetSampleRate( unsigned int sampleRate ) override
	{
		sampleRateSeen = (int)sampleRate;
		Effect::SetSampleRate( sampleRate );
	}

private:
	static int Option( const std::shared_ptr< ParamOption >& p, int last )
	{
		return std::max( 0, std::min( last, (int)std::lround( p->GetRealValue() ) ) );
	}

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
		return clamp01( ( 20.0f * std::log10( std::max( mx, 1e-6f ) ) + 80.0f ) / 60.0f );
	}

	void Update( int W, int H, int mask )
	{
		const float dt      = std::max( 0.0f, std::min( deltaTime, 0.1f ) );
		const float raw[ 3 ] = { BandLevel( 30.0f, 150.0f ), BandLevel( 150.0f, 2000.0f ), BandLevel( 2000.0f, 12000.0f ) };
		const float sens    = pAudio->GetValue() * 2.0f;
		float band[ 3 ];
		for( int i = 0; i < 3; ++i )
		{
			peak[ i ] = std::max( raw[ i ], peak[ i ] * std::pow( 0.5f, dt / 8.0f ) );
			band[ i ] = clamp01( raw[ i ] / std::max( peak[ i ], 0.02f ) );
			u.audio[ i ] = clamp01( band[ i ] * sens );
		}
		sinceBeat += dt;
		if( band[ 0 ] > bassAvg * 1.35f + 0.08f && sinceBeat > 0.2f )
		{
			beatEnv   = 1.0f;
			sinceBeat = 0.0f;
		}
		bassAvg += ( band[ 0 ] - bassAvg ) * std::min( 1.0f, dt * 2.0f );
		beatEnv *= std::exp( -dt * 8.0f );
		u.audio[ 3 ] = clamp01( beatEnv * sens );

		const float speed = pSpeed->GetValue();
		phase += dt * 1.2f * speed * speed;
		u.seconds = timeNow;
		Set4( u.ctl, pIntensity->GetValue(), speed, pOrganic->GetValue(), pHue->GetValue() );
		Set4( u.time, phase, (float)W / (float)H, pGlitch->GetValue(), 0.0f );
		Set4( u.extra, (float)Option( pStyle, 5 ), (float)mask, pAudio->GetValue(), age );
		Set4( u.look, pBackdrop->GetValue(), 0.0f, 0.0f, 0.0f );
		Set4( u.post, pGlitch->GetValue(), timeNow, u.audio[ 3 ], pHue->GetValue() );
		Set4( u.meters, pThreshold->GetValue(), pSoft->GetValue(), pPicture->GetValue(), dt );
		Set4( u.host, bpm / 200.0f, barPhase, 0.0f, 0.0f );
	}

	static void Set4( float* d, float a, float b, float c, float e )
	{
		d[ 0 ] = a;
		d[ 1 ] = b;
		d[ 2 ] = c;
		d[ 3 ] = e;
	}

	void Pass( const char* path, kz::Target& t, const std::vector< kz::Input >& ins )
	{
		kz::Program* p = Shader( path );
		if( !p )
			return;
		glBindFramebuffer( GL_FRAMEBUFFER, t.fbo );
		glViewport( 0, 0, t.w, t.h );
		glUseProgram( p->Id() );
		u.Apply( *p, t.w, t.h );
		kz::BindInputs( *p, ins );
		quad.Draw();
		kz::UnbindInputs( ins.size() );
	}

	static kz::Input In( const kz::Target& t )
	{
		return { t.tex, std::max( t.w, 1 ), std::max( t.h, 1 ) };
	}

	void Render( const kz::Input& camera, int W, int H, GLuint host )
	{
		const int w2 = std::max( 1, W / 2 ), h2 = std::max( 1, H / 2 ), w4 = std::max( 1, W / 4 ), h4 = std::max( 1, H / 4 );
		const int style = Option( pStyle, 5 ), mask = Option( pMask, 2 );
		const int old   = 1 - cur;
		bool ok = true;
		for( int i = 0; i < 2; ++i )
			ok = ok && key[ i ].Ensure( w2, h2, 1 ) && ( mask != 2 || room[ i ].Ensure( w2, h2, 1 ) ) && ( style != 1 || trail[ i ].Ensure( w2, h2, 1 ) );
		ok = ok && blurA.Ensure( w4, h4, 1 ) && blurB.Ensure( w4, h4, 1 );
		if( !ok )
			return;
		if( mask == 2 )
			Pass( "fx/background.frag", room[ cur ], { camera, In( room[ old ] ) } );
		std::vector< kz::Input > ki = { camera, In( key[ old ] ) };
		if( mask == 2 )
			ki.push_back( In( room[ cur ] ) );
		Pass( "fx/key.frag", key[ cur ], ki );
		const float backdrop = u.look[ 0 ];
		Set4( u.look, 1.0f, 0.0f, 0.0f, 0.0f );
		Pass( "fx/blur.frag", blurA, { In( key[ cur ] ) } );
		Set4( u.look, 0.0f, 1.0f, 0.0f, 0.0f );
		Pass( "fx/blur.frag", blurB, { In( blurA ) } );
		Set4( u.look, backdrop, 0.0f, 0.0f, 0.0f );
		std::vector< kz::Input > ins = { camera, In( key[ cur ] ), In( blurB ) };
		if( style == 1 )
		{
			const float keepAge = u.extra[ 3 ];
			if( lastStyle != 1 )
				u.extra[ 3 ] = 0.0f;// no trails left over from an earlier time
			Pass( "fx/trail.frag", trail[ cur ], { In( key[ cur ] ), In( trail[ old ] ) } );
			u.extra[ 3 ] = keepAge;
			ins.push_back( In( trail[ cur ] ) );
		}
		else if( style == 2 )
		{
			if( !logo )
				logo = kz::UploadTexture( kzLogo );
			ins.push_back( { logo, kzLogo.w, kzLogo.h } );
		}
		lastStyle = style;
		cur       = old;

		glBindFramebuffer( GL_FRAMEBUFFER, host );
		glViewport( currentViewport.x, currentViewport.y, W, H );
		kz::Program* p = Shader( "fx/crowd.frag" );
		if( !p )
		{
			std::string err;// a shader failed: pass the picture through (the error is in Arena's log)
			if( !copy.Ready() && !copy.Build( kGlsl_kz_copy, err ) )
				return;
			p   = &copy;
			ins = { camera };
		}
		glUseProgram( p->Id() );
		u.Apply( *p, W, H );
		kz::BindInputs( *p, ins );
		quad.Draw();
		kz::UnbindInputs( ins.size() );
		glUseProgram( 0 );
	}

	kz::Program* Shader( const std::string& path )
	{
		auto& slot = programs[ path ];
		if( !slot )
		{
			slot.reset( new kz::Program );
			std::string src, err;
#ifdef KOSMIK_DEV_DIR
			std::ifstream f( std::string( KOSMIK_DEV_DIR ) + "/" + path, std::ios::binary );
			std::stringstream ss;
			ss << f.rdbuf();
			src = ss.str();
#endif
			if( src.empty() )
				src = kz::Embedded( path );
			if( !slot->Build( src, err ) )
				kz::Log( "Kosmik FX " + path + " failed: " + err );
		}
		return slot->Ready() ? slot.get() : nullptr;
	}

	std::shared_ptr< ParamOption > pStyle, pMask;
	std::shared_ptr< Param > pIntensity, pSpeed, pOrganic, pHue, pGlitch, pAudio, pThreshold, pSoft, pPicture, pBackdrop;
	std::shared_ptr< ParamTrigger > pNext;
	std::shared_ptr< ParamFFT > pFFT;
	std::map< std::string, std::unique_ptr< kz::Program > > programs;
	std::array< kz::Target, 2 > room, key, trail;
	kz::Target blurA, blurB;
	kz::Program copy;
	GLuint logo = 0;
	kz::Uniforms u;
	kz::Latch latch;
	std::chrono::steady_clock::time_point lastFrame = {};
	float peak[ 3 ] = { 0.02f, 0.02f, 0.02f };
	float age = 0.0f, phase = 0.0f, beatEnv = 0.0f, bassAvg = 0.0f, sinceBeat = 1.0f;
	int cur = 0, lastMask = -1, lastStyle = -1, sampleRateSeen = 0;
};

static PluginInstance p = Effect::CreatePlugin< KosmikFX >( {
	"KZFX",     // plugin ID, the same on Mac and Windows
	"Kosmik FX" // name in Arena's Effects; OSC addresses use "kosmikfx"
} );

// Kosmik Look: the theme post stages (Glitch, Acid, Pixel, CRT, Prism, Tape, Neon, Haze, Liquid, Haunt) as one
// effect with a Style option, usable on any clip, layer, group or the composition.
// The styles come from visuals/post/manifest.json (embedded by tools/embed_shaders.py).
#include <FFGLSDK.h>
#include <map>
#include <memory>
#include "kz_gl.h"

using namespace ffglqs;

class KosmikLook : public Effect
{
public:
	KosmikLook()
	{
		std::vector< ParamOption::Option > styles;
		for( const auto& p : kzPosts )
			styles.push_back( { p.name, (float)p.id } );
		if( styles.empty() )
			styles.push_back( { "None", 0 } );
		AddParam( pStyle = ParamOption::Create( "Style", styles ) );
		AddParam( pAmount = Param::Create( "Amount", 0.3f ) );
		AddParam( pHue = Param::Create( "Hue", 0.0f ) );
		AddParam( pBeat = Param::Create( "Beat", 0.0f ) );// link it to Arena's audio FFT for beat flashes
		AddParam( pOpaque = ParamBool::Create( "Opaque", false ) );
		SetFragmentShader( "void main() { fragColor = texture(inputTexture, i_uv); }" );
	}

	FFResult ProcessOpenGL( ProcessOpenGLStruct* in ) override
	{
		UpdateAudioAndTime();
		if( !in || in->numInputTextures < 1 || !in->inputTextures[ 0 ] )
			return FF_FAIL;
		const FFGLTextureStruct& tex = *in->inputTextures[ 0 ];
		if( !warned && ( tex.HardwareWidth != tex.Width || tex.HardwareHeight != tex.Height ) )
		{
			warned = true;
			kz::Log( "Kosmik Look: padded input texture, edges may be off" );
		}
		const int si = std::max( 0, std::min( (int)kzPosts.size() - 1, (int)std::lround( pStyle->GetRealValue() ) ) );
		kz::Program* prog = kzPosts.empty() ? nullptr : Style( si );
		if( !prog )
			prog = Builtin();
		if( !prog )
			return FF_FAIL;

		const int W = std::max( 1, (int)currentViewport.width ), H = std::max( 1, (int)currentViewport.height );
		const float amount = pAmount->GetValue(), hue = pHue->GetValue(), beat = pBeat->GetValue();
		kz::Uniforms u;
		u.seconds = timeNow;
		u.time[ 0 ] = timeNow;
		u.time[ 1 ] = (float)W / (float)H;
		u.time[ 2 ] = amount;
		u.ctl[ 3 ]  = hue;
		u.audio[ 3 ] = beat;
		u.post[ 0 ] = amount;
		u.post[ 1 ] = timeNow;
		u.post[ 2 ] = beat;
		u.post[ 3 ] = hue;
		if( !kzPosts.empty() )
		{
			const KzPost& P = kzPosts[ si ];
			for( int i = 0; i < 4; ++i )
				u.look[ i ] = P.look[ i ];
			if( P.opaque >= 0 && P.opaque < 4 )
				u.look[ P.opaque ] = pOpaque->GetValue() > 0.5f ? 1.0f : 0.0f;
		}
		glUseProgram( prog->Id() );
		u.Apply( *prog, W, H );
		kz::BindInputs( *prog, { { tex.Handle, (int)std::max( 1u, tex.Width ), (int)std::max( 1u, tex.Height ) } } );
		quad.Draw();
		kz::UnbindInputs( 1 );
		glUseProgram( 0 );
		consumeAllTrigger();
		return FF_SUCCESS;
	}

	void Clean() override
	{
		programs.clear();
		copy.Release();
	}

private:
	kz::Program* Style( int si )
	{
		auto& slot = programs[ si ];
		if( !slot )
		{
			slot.reset( new kz::Program );
			const std::string path = kzPosts[ si ].shader;
			const std::string src  = kz::Embedded( path );
			std::string err        = src.empty() ? "not embedded" : "";
			if( src.empty() || !slot->Build( src, err ) )
				kz::Log( std::string( "Kosmik Look style " ) + kzPosts[ si ].name + " failed, passing the picture through: " + err );
		}
		return slot->Ready() ? slot.get() : nullptr;
	}

	kz::Program* Builtin()
	{
		std::string err;
		if( !copy.Ready() && !copy.Build( kGlsl_kz_copy, err ) )
			return nullptr;
		return &copy;
	}

	std::shared_ptr< ParamOption > pStyle;
	std::shared_ptr< Param > pAmount, pHue, pBeat;
	std::shared_ptr< ParamBool > pOpaque;
	std::map< int, std::unique_ptr< kz::Program > > programs;
	kz::Program copy;
	bool warned = false;
};

static PluginInstance p = Effect::CreatePlugin< KosmikLook >( {
	"KZLK",       // plugin ID, the same on Mac and Windows
	"Kosmik Look" // name in Arena's Effects; OSC addresses use "kosmiklook"
} );

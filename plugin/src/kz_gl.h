// Shared OpenGL helpers for the Kosmik plugins: shader programs with readable error logs, render targets
// (ping-pong capable), embedded textures, and the uniforms every Kosmik shader sees.
// Portable C++ only (Windows + macOS). OpenGL 4.1 core, like Arena's FFGL context on macOS.
#pragma once
#include <FFGLSDK.h>
#include <algorithm>
#include <cmath>
#include <string>
#include <unordered_map>
#include <vector>
#include "generated/shaders.h"

namespace kz
{
inline float clamp01( float v )
{
	return std::max( 0.0f, std::min( 1.0f, v ) );
}

inline void Log( const std::string& s )
{
	FFGLLog::LogToHost( ( "Kosmik: " + s ).c_str() );
}

// Arena can deliver a button's press and its release before the next frame (API calls, fast MIDI taps), and the
// quickstart trigger then reads 0. Plugins note every press in SetFloatParameter and take it in the next frame.
class Latch
{
public:
	void Note( unsigned int i, float v )
	{
		if( v <= 0.5f )
			return;
		if( i >= fired.size() )
			fired.resize( i + 1, false );
		fired[ i ] = true;
	}
	void Clear() { fired.clear(); }
	bool Take( unsigned int i )
	{
		if( i >= fired.size() || !fired[ i ] )
			return false;
		fired[ i ] = false;
		return true;
	}

private:
	std::vector< bool > fired;
};

// The vertex shader for every pass: full-screen quad, i_uv 0..1 (maxUV scales it for effect inputs).
static const char* kVertex = R"(#version 410 core
uniform vec2 kzMaxUV;
layout( location = 0 ) in vec4 vPosition;
layout( location = 1 ) in vec2 vUV;
out vec2 i_uv;
void main() { gl_Position = vPosition; i_uv = vUV; }
)";

// Looks up a shader file embedded by tools/embed_shaders.py ("classic/tunnel.frag"). Empty if missing.
inline std::string Embedded( const std::string& path )
{
	for( const auto& f : kzShaderFiles )
		if( path == f.path )
			return f.text;
	return std::string();
}

class Program
{
public:
	Program() = default;
	Program( const Program& ) = delete;
	Program& operator=( const Program& ) = delete;
	~Program()
	{
		Release();
	}
	// Compiles "#version 410 core" + kz_header + body. Returns false and fills `error` on failure.
	bool Build( const std::string& body, std::string& error )
	{
		Release();
		const std::string fs = std::string( "#version 410 core\n" ) + kGlsl_kz_header + "\n#line 1 1\n" + body;
		GLuint v = CompileStage( GL_VERTEX_SHADER, kVertex, error );
		if( !v )
			return false;
		GLuint f = CompileStage( GL_FRAGMENT_SHADER, fs.c_str(), error );
		if( !f )
		{
			glDeleteShader( v );
			return false;
		}
		id = glCreateProgram();
		glAttachShader( id, v );
		glAttachShader( id, f );
		glLinkProgram( id );
		glDeleteShader( v );
		glDeleteShader( f );
		GLint ok = 0;
		glGetProgramiv( id, GL_LINK_STATUS, &ok );
		if( !ok )
		{
			char buf[ 2048 ] = { 0 };
			glGetProgramInfoLog( id, sizeof( buf ) - 1, nullptr, buf );
			error = std::string( "link: " ) + buf;
			Release();
			return false;
		}
		return true;
	}
	void Release()
	{
		if( id )
			glDeleteProgram( id );
		id = 0;
		locs.clear();
	}
	bool Ready() const
	{
		return id != 0;
	}
	GLuint Id() const
	{
		return id;
	}
	GLint Loc( const char* name )
	{
		auto it = locs.find( name );
		if( it != locs.end() )
			return it->second;
		GLint l = glGetUniformLocation( id, name );
		locs[ name ] = l;
		return l;
	}
	void Set( const char* n, float a )
	{
		GLint l = Loc( n );
		if( l >= 0 )
			glUniform1f( l, a );
	}
	void Set( const char* n, float a, float b )
	{
		GLint l = Loc( n );
		if( l >= 0 )
			glUniform2f( l, a, b );
	}
	void Set( const char* n, float a, float b, float c, float d )
	{
		GLint l = Loc( n );
		if( l >= 0 )
			glUniform4f( l, a, b, c, d );
	}
	void SetInt( const char* n, int a )
	{
		GLint l = Loc( n );
		if( l >= 0 )
			glUniform1i( l, a );
	}

private:
	static GLuint CompileStage( GLenum type, const char* src, std::string& error )
	{
		GLuint s = glCreateShader( type );
		glShaderSource( s, 1, &src, nullptr );
		glCompileShader( s );
		GLint ok = 0;
		glGetShaderiv( s, GL_COMPILE_STATUS, &ok );
		if( !ok )
		{
			char buf[ 2048 ] = { 0 };
			glGetShaderInfoLog( s, sizeof( buf ) - 1, nullptr, buf );
			error = buf;
			glDeleteShader( s );
			return 0;
		}
		return s;
	}
	GLuint id = 0;
	std::unordered_map< std::string, GLint > locs;
};

// A texture you can render into. format 0 = RGBA8, 1 = RGBA16F, 2 = RGBA32F; linear filtering, clamped edges.
struct Target
{
	Target() = default;
	Target( const Target& ) = delete;
	Target& operator=( const Target& ) = delete;
	~Target()
	{
		Release();
	}
	GLuint fbo = 0, tex = 0;
	int w = 0, h = 0;
	int hdr = 0;// format
	bool Ensure( int width, int height, int wantHdr )
	{
		if( fbo && width == w && height == h && wantHdr == hdr )
			return true;
		Release();
		w   = width;
		h   = height;
		hdr = wantHdr;
		glGenTextures( 1, &tex );
		glBindTexture( GL_TEXTURE_2D, tex );
		glTexImage2D( GL_TEXTURE_2D, 0, hdr == 2 ? GL_RGBA32F : hdr == 1 ? GL_RGBA16F : GL_RGBA8, w, h, 0, GL_RGBA, hdr ? GL_FLOAT : GL_UNSIGNED_BYTE, nullptr );
		glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR );
		glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
		glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE );
		glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE );
		glBindTexture( GL_TEXTURE_2D, 0 );
		GLint prev = 0;
		glGetIntegerv( GL_FRAMEBUFFER_BINDING, &prev );
		glGenFramebuffers( 1, &fbo );
		glBindFramebuffer( GL_FRAMEBUFFER, fbo );
		glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, tex, 0 );
		const bool ok = glCheckFramebufferStatus( GL_FRAMEBUFFER ) == GL_FRAMEBUFFER_COMPLETE;
		if( ok )
		{
			glClearColor( 0, 0, 0, 0 );
			glClear( GL_COLOR_BUFFER_BIT );
		}
		glBindFramebuffer( GL_FRAMEBUFFER, (GLuint)prev );
		if( !ok )
		{
			Log( "render target " + std::to_string( w ) + "x" + std::to_string( h ) + " incomplete" );
			Release();
		}
		return ok;
	}
	void Release()
	{
		if( fbo )
			glDeleteFramebuffers( 1, &fbo );
		if( tex )
			glDeleteTextures( 1, &tex );
		fbo = tex = 0;
		w = h = 0;
	}
};

// Embedded textures (tools/embed_shaders.py): RGBA rows bottom-up, each channel plane PackBits-compressed.
inline GLuint UploadTexture( const KzTexture& t )
{
	std::vector< unsigned char > rgba( (size_t)t.w * t.h * 4, 0 );
	size_t i = 0, px = 0, plane = 0;
	const size_t n = (size_t)t.w * t.h;
	while( i < t.size && plane < 4 )
	{
		int c = (signed char)t.data[ i++ ];
		if( c >= 0 )
		{
			for( int k = 0; k <= c && i < t.size; ++k, ++px )
				rgba[ px * 4 + plane ] = t.data[ i++ ];
		}
		else if( c != -128 && i < t.size )
		{
			const unsigned char v = t.data[ i++ ];
			for( int k = 0; k < 1 - c; ++k, ++px )
				rgba[ px * 4 + plane ] = v;
		}
		if( px >= n )
		{
			px = 0;
			++plane;
		}
	}
	GLuint id = 0;
	glGenTextures( 1, &id );
	glBindTexture( GL_TEXTURE_2D, id );
	glTexImage2D( GL_TEXTURE_2D, 0, GL_RGBA8, t.w, t.h, 0, GL_RGBA, GL_UNSIGNED_BYTE, rgba.data() );
	glGenerateMipmap( GL_TEXTURE_2D );
	glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR );
	glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
	glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE );
	glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE );
	glBindTexture( GL_TEXTURE_2D, 0 );
	return id;
}

// One input of a pass: texture id + its size, bound to sTD2DInputs[i] with uTD2DInfos[i].res = (1/w, 1/h, w, h).
struct Input
{
	GLuint tex = 0;
	int w = 1, h = 1;
};

inline void BindInputs( Program& p, const std::vector< Input >& in )
{
	static const char* sNames[ 4 ] = { "sTD2DInputs[0]", "sTD2DInputs[1]", "sTD2DInputs[2]", "sTD2DInputs[3]" };
	static const char* rNames[ 4 ] = { "uTD2DInfos[0].res", "uTD2DInfos[1].res", "uTD2DInfos[2].res", "uTD2DInfos[3].res" };
	for( size_t i = 0; i < in.size() && i < 4; ++i )
	{
		glActiveTexture( GL_TEXTURE0 + (GLenum)i );
		glBindTexture( GL_TEXTURE_2D, in[ i ].tex );
		p.SetInt( sNames[ i ], (int)i );
		p.Set( rNames[ i ], 1.0f / in[ i ].w, 1.0f / in[ i ].h, (float)in[ i ].w, (float)in[ i ].h );
	}
}

inline void UnbindInputs( size_t count )
{
	for( size_t i = count; i-- > 0; )
	{
		glActiveTexture( GL_TEXTURE0 + (GLenum)i );
		glBindTexture( GL_TEXTURE_2D, 0 );
	}
	glActiveTexture( GL_TEXTURE0 );
}

// The values every Kosmik shader can read (names as in the TouchDesigner rig).
struct Uniforms
{
	float audio[ 4 ]  = { 0, 0, 0, 0 };// low, mid, high, beat
	float ctl[ 4 ]    = { 0.7f, 0.3f, 0.3f, 0 };// intensity, speed, organic, hue
	float time[ 4 ]   = { 0, 16.0f / 9.0f, 0, 0 };// phase, aspect, glitch, beat count
	float extra[ 4 ]  = { 0, 0, 0, 0 };// scene, rate, Audio knob, seconds since the visual or scene changed
	float look[ 4 ]   = { 1, 1, 0, 0 };// active, pixel base
	float post[ 4 ]   = { 0, 0, 0, 0 };// glitch, time, beat, hue
	float meters[ 4 ] = { 0, 0, 0, 0 };
	float host[ 4 ]   = { 0, 0, 0, 0 };// bpm / 200, bar phase, fft seen, debug
	float seconds     = 0;
	void Apply( Program& p, int outW, int outH ) const
	{
		p.Set( "uAudio", audio[ 0 ], audio[ 1 ], audio[ 2 ], audio[ 3 ] );
		p.Set( "uCtl", ctl[ 0 ], ctl[ 1 ], ctl[ 2 ], ctl[ 3 ] );
		p.Set( "uTime", time[ 0 ], time[ 1 ], time[ 2 ], time[ 3 ] );
		p.Set( "uExtra", extra[ 0 ], extra[ 1 ], extra[ 2 ], extra[ 3 ] );
		p.Set( "uLook", look[ 0 ], look[ 1 ], look[ 2 ], look[ 3 ] );
		p.Set( "uPost", post[ 0 ], post[ 1 ], post[ 2 ], post[ 3 ] );
		p.Set( "uGlitch", post[ 0 ], post[ 1 ], post[ 2 ], post[ 3 ] );
		p.Set( "uMeters", meters[ 0 ], meters[ 1 ], meters[ 2 ], meters[ 3 ] );
		p.Set( "uHost", host[ 0 ], host[ 1 ], host[ 2 ], host[ 3 ] );
		p.Set( "uTDOutputInfo.res", 1.0f / std::max( outW, 1 ), 1.0f / std::max( outH, 1 ), (float)outW, (float)outH );
		p.Set( "resolution", (float)outW, (float)outH );
		p.Set( "uSeconds", seconds );
	}
};

}// namespace kz

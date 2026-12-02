// Drop detection: the bass was there, went away for a while (breakdown / build-up, with other sound still playing) and
// comes back. Levels are 0-1 on a dB scale (1 = 60 dB above 0). tools/test_drop.cpp runs it without Arena.
#pragma once
#include <algorithm>

namespace kz
{
class DropDetector
{
public:
	// One frame: seconds since the last one, bass level, level of the rest. True on the frame of a drop.
	bool Step( float dt, float low, float rest )
	{
		// Bass envelope: up at once, down with 0.25 s; the gaps between two kicks are not a breakdown.
		env = low > env ? low : env + ( low - env ) * std::min( 1.0f, dt / 0.25f );
		restRef = std::max( rest, restRef - 0.01f * dt );
		since += dt;
		const bool quiet = env < ref - 0.13f;// 8 dB under the usual bass
		if( env > ref )
			ref += ( env - ref ) * std::min( 1.0f, dt / 2.0f );
		else if( !quiet || quietFor > 64.0f )// keep the reference in a breakdown, but not for ever (volume turned down)
			ref = std::max( 0.0f, ref - 0.01f * dt );
		if( quiet )
		{
			quietFor += dt;
			if( rest > 0.1f && rest > restRef - 0.35f )
				soundFor += dt;
			return false;
		}
		loudFor += dt;
		if( env < ref - 0.08f )
			return false;
		// The bass is (back) at its usual level.
		const bool drop = quietFor >= 3.0f && soundFor > quietFor * 0.5f && heard >= 8.0f && since >= 15.0f && ref > 0.15f;
		heard += loudFor;
		loudFor = quietFor = soundFor = 0.0f;
		if( drop )
			since = 0.0f;
		return drop;
	}

private:
	float env = 0.0f, ref = 0.0f, restRef = 0.0f;
	float quietFor = 0.0f, soundFor = 0.0f, loudFor = 0.0f, heard = 0.0f, since = 15.0f;
};
}// namespace kz

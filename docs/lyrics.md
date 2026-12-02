# Live lyrics (macOS)

The **Lyrics: Kinetic** visual (deck "Lyrics") shows the text in the clip's **Text** parameter. Type anything there, or
let the helper `kosmik-lyrics` send the line that is being sung. Empty text is transparent.
Scenes: 1 Stack, 2 Outline, 3 Wave, 4 Wall.

1. `bash tools/kosmik-lyrics/build.sh` (needs the Xcode command line tools).
2. Once per set: `build/kosmik-lyrics index "<folder with the songs you will play>"`. It makes a fingerprint of each
   song (about 1 s each) and looks up its lyrics. Run it again after adding songs.
3. At the party, with Arena open (OSC input on, port 7000): `build/kosmik-lyrics run`. macOS asks for the microphone
   the first time. Ctrl-C stops it and clears the text. It writes to every Kosmik clip of the open deck.

Test without sound: `build/kosmik-lyrics run --file song.flac --start 60` (`--pitch 1.05` = played 5 % faster).
One line by hand: `build/kosmik-lyrics say "HELLO"`.

**What it can't do**
- It only knows songs you indexed. Shazam's own catalog (`--online`) needs an app signed with Apple's ShazamKit
  entitlement, which a command line tool doesn't have.
- Lyrics must fit your version's length (+-5 s), so remixes and extended mixes mostly have none. A `.lrc` file with the
  same name next to the song always wins.
- Speed changes with the pitch (key lock off) work up to about +-8 %. With key lock on, more than about 2 % may not be
  recognised.
- In a blend of two songs it follows whichever it recognises.

**Privacy:** no audio leaves the computer. LRCLIB (lrclib.net) gets artist and title while indexing, nothing at
the party. The microphone is only on while `run` is running.

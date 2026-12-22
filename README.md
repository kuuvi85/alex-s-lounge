# The Listening Room

A static puzzle page that reveals a clue when it hears Beethoven’s *Fidelio* overture, Op. 72b. The page starts listening when you open it and allow microphone access. If your browser requires a tap to start, tap the portrait when prompted. Play the overture out loud. If playback pauses on the listening device, play it from another device. Matching happens in the browser, which stops the microphone when it recognizes the music.

The portrait starts to react after roughly four seconds and updates its expression once a second, easing back into a frown if the score dips. The clue appears once two short matches follow the same passage in the score or the longer listening checks confirm the overture.

The matcher follows the overture’s pitch sequence across performances. Quiet passages and noisy rooms may require more listening time. For a known starting point, try the [Philadelphia Orchestra recording conducted by Riccardo Muti](https://open.spotify.com/track/71jEDa4tGKbLSiqVjwiGW0).

## Run and publish

1. Run `python3 -m http.server 8000` from the repository root and visit `http://localhost:8000`.
2. Replace “Clue to be added.” inside the `reveal` section in `index.html`.
3. Push the files to GitHub. Under **Settings → Pages**, choose **Deploy from a branch** and select the branch and **/ (root)**. Use the resulting HTTPS URL. [GitHub Pages publishing instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Reference data

`fidelio-chroma.bin` contains pitch features generated from Will Oram’s [public-domain Mutopia edition of the overture](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=377), rendered using FluidSynth and the TimGM6mb SoundFont. The reference is included with the site. To regenerate it, extract `fidelio.mid` from Mutopia’s MIDI archive and run the following with FluidSynth, FFmpeg and Node.js installed.

```sh
fluidsynth -ni -R 0 -C 0 -r 24000 -F overture.wav /path/to/TimGM6mb.sf2 fidelio.mid
ffmpeg -v error -i overture.wav -vn -ac 1 -ar 12000 -f f32le - | node scripts/make-reference.mjs
```

## Artwork

`alex-portrait.png` was generated with the built-in image generator. The animated mouth is drawn on a canvas.

<details>
<summary>Portrait generation prompt</summary>

> Stylized editorial illustration for an interactive portrait. A tightly framed, straight-on and perfectly upright head of Alex DeLarge as Malcolm McDowell in A Clockwork Orange, unmistakable black bowler hat, pale peach complexion, short swept brown hair and blue eyes with prominent black false lower eyelashes under his right eye (viewer’s left). Entire hat and chin visible with small equal margins. Cut out the head, hat, and a tiny sliver of upper neck against genuine transparency. Rich orange-toned retro screenprint with clean dark outlines, bold angular patches of warm color, subtle halftone limited to shadows, and intense eye contact. Center the nose and philtrum on the vertical centerline. The uninterrupted patch of flat warm peach skin between the philtrum and chin is essential: completely omit the mouth and lips, with no lip marks, lines, shading or crease in that patch, so an animated drawn mouth can be placed there later. Preserve anatomical nose and chin. One head only, no text, no frame, no symbols, no shoulders.

</details>

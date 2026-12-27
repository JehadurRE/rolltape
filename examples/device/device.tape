# Device frame + cards + chapters + sound + spring camera, one tape.
# music.wav is a tiny procedurally generated loop (CC0, like the
# bundled SFX); before.png is the previous design for Compare.
#   node examples/device/server.mjs
#   rolltape examples/device/device.tape
Output examples/device/device.mp4 examples/device/device.png examples/device/device.vtt

Set Device iphone-15
Set Scale 2
Set Fps 24
Set Theme dark
Set Motion spring
Set FollowCursor true
Set Sound on
Set Compare slider
Set AutoZoom true

TitleCard "আমার সোনার বাংলা" "Mobile first, framed as a phone" 1.6s
Audio music.wav volume=0.25 fade=1s
Compare before.png

Goto http://127.0.0.1:4178
Chapter "Intro"
Caption "A real mobile viewport" 1.2s
Type "#name" "Jehadur" 45ms
Chapter "Save"
Click "Save"
Caption "Saved" 1.2s
OutroCard "Try it today" "rolltape" 1.4s

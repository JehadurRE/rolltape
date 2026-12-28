Output narrated.mp4 narrated.png
Set Viewport 1280x800
Set Capture continuous
Set Theme dark
# The page itself stays neutral unless you opt in:
# Set ColorScheme dark
Audio narration.wav kind=voice at=ready

Goto http://localhost:3000
Chapter "Start"
Click "Start"
Wait text="Ready" 5s
Cue "ready"
Caption "Ready — narration starts exactly here" 2s
Click "Next"

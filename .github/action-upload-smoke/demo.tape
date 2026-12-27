# Smoke tape for the action-upload CI job: proves `upload: true` really
# uploads an artifact from the composite action (regression test for the
# ACTIONS_RUNTIME_TOKEN failure). Rendered against examples/fixture.
Output action-upload-smoke.png

Set Width 640
Set Height 400
Set Fps 8
Set Padding 24
Set Scale 1
Set Watermark false

Goto http://127.0.0.1:4174/
Wait "Dashboard"
Click "New project"
Caption "Artifact upload smoke" 600ms

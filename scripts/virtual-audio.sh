#!/usr/bin/env bash
# Headless Linux has no audio device, so Firefox's AudioContext never leaves "suspended". This starts a free PulseAudio
# null sink (apt-get install pulseaudio) so browser audio suites can run. Test infrastructure only.
set -e
pulseaudio --start --exit-idle-time=-1 -D 2>/dev/null || true
sleep 1
pactl list short sinks | grep -q qa || pactl load-module module-null-sink sink_name=qa >/dev/null
pactl set-default-sink qa
echo "virtual audio sink ready"

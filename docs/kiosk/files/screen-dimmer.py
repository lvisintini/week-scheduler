#!/usr/bin/env python3
"""Dims the display when nobody is around.

Movement (PIR sensor) or a touch on the screen brings it to full brightness.
After a while with no activity it dims, then switches the backlight off.
At night, movement only brings it to a low brightness, fading up gently, so it
doesn't glare in a dark room; a touch then gives full brightness until it dims.
"""
import glob
import select
import threading
import time

import evdev
from gpiozero import MotionSensor

# ---- Settings -------------------------------------------------------------
PIR_GPIO = 17            # GPIO number of the sensor's OUT wire (physical pin 11)
BRIGHT_PERCENT = 100     # brightness when someone is around
DIM_PERCENT = 10         # brightness after DIM_AFTER seconds of no activity
DIM_AFTER = 5 * 60       # seconds
OFF_AFTER = 15 * 60      # seconds; 0 = never switch fully off
NIGHT_FROM = "22:00"     # night hours, by the Pi's clock; the same time twice = no night
NIGHT_UNTIL = "06:30"
NIGHT_PERCENT = 15       # brightness at night when movement wakes it; a touch gives BRIGHT_PERCENT
# ---------------------------------------------------------------------------

last_activity = time.monotonic()
last_touch = float("-inf")


def activity():
    global last_activity
    last_activity = time.monotonic()


def touch():
    global last_activity, last_touch
    now = time.monotonic()
    last_activity = now
    last_touch = now


def minutes(hhmm):
    """'22:00' -> 1320 (minutes after midnight)."""
    try:
        h, m = hhmm.split(":")
        h, m = int(h), int(m)
        if 0 <= h < 24 and 0 <= m < 60:
            return h * 60 + m
    except ValueError:
        pass
    raise SystemExit(f"Night hours must look like 22:00, not {hhmm!r}")


def is_night(start, end):
    t = time.localtime()
    now = t.tm_hour * 60 + t.tm_min
    if start <= end:
        return start <= now < end
    return now >= start or now < end      # night past midnight, e.g. 22:00-06:30


class Backlight:
    def __init__(self):
        paths = sorted(glob.glob("/sys/class/backlight/*"))
        if not paths:
            raise SystemExit("No backlight found in /sys/class/backlight - is the display connected?")
        self.path = paths[0]
        self.max = int(self._read("max_brightness"))
        self.level = int(self._read("brightness"))
        print(f"Backlight: {self.path} (max {self.max})", flush=True)

    def _read(self, name):
        with open(f"{self.path}/{name}") as f:
            return f.read().strip()

    def _write(self, name, value):
        try:
            with open(f"{self.path}/{name}", "w") as f:
                f.write(str(value))
        except OSError:
            pass  # e.g. bl_power not supported

    def fade_to(self, percent, seconds):
        target = round(self.max * percent / 100)
        if target == self.level:
            return
        if target > 0:
            self._write("bl_power", 0)       # make sure the backlight is on
        steps = max(1, int(seconds * 25))
        start = self.level
        for i in range(1, steps + 1):
            self._write("brightness", round(start + (target - start) * i / steps))
            time.sleep(seconds / steps)
        self.level = target
        if target == 0:
            self._write("bl_power", 4)       # fully off, where supported


def is_touchscreen(dev):
    abs_codes = [c[0] if isinstance(c, tuple) else c
                 for c in dev.capabilities().get(evdev.ecodes.EV_ABS, [])]
    return evdev.ecodes.ABS_MT_POSITION_X in abs_codes or evdev.ecodes.ABS_X in abs_codes


def watch_touch():
    """Treat any touch on the screen as activity (reads events without blocking the kiosk)."""
    while True:
        devices = []
        try:
            devices = [d for d in map(evdev.InputDevice, evdev.list_devices()) if is_touchscreen(d)]
        except OSError:
            pass
        if not devices:
            time.sleep(5)            # touchscreen not ready yet; try again
            continue
        print("Touch devices: " + ", ".join(d.name for d in devices), flush=True)
        fds = {d.fd: d for d in devices}
        try:
            while True:
                ready, _, _ = select.select(fds, [], [])
                for fd in ready:
                    for _ in fds[fd].read():
                        touch()
        except OSError:
            time.sleep(1)            # device went away; look for it again


def main():
    night_from, night_until = minutes(NIGHT_FROM), minutes(NIGHT_UNTIL)
    backlight = Backlight()
    pir = MotionSensor(PIR_GPIO)
    pir.when_motion = activity
    threading.Thread(target=watch_touch, daemon=True).start()
    dimmed_at = float("-inf")    # a touch after this gives full brightness at night too

    while True:
        if pir.motion_detected:
            activity()
        now = time.monotonic()
        idle = now - last_activity
        night = is_night(night_from, night_until)
        if idle < DIM_AFTER:
            if night and last_touch <= dimmed_at:
                backlight.fade_to(NIGHT_PERCENT, 1.5)  # wake gently at night
            else:
                backlight.fade_to(BRIGHT_PERCENT, 0.3) # wake quickly
        else:
            dimmed_at = now
            if OFF_AFTER and idle >= OFF_AFTER:
                backlight.fade_to(0, 2)
            else:                                      # dim gently, never above the night level
                backlight.fade_to(min(DIM_PERCENT, NIGHT_PERCENT) if night else DIM_PERCENT, 2)
        time.sleep(0.5)


if __name__ == "__main__":
    main()

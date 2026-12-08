"""
USB-Serial LoRa Bridge for Raspberry Pi Pico Control Hub <-> NEXTCAMPUS Flask Backend.
Supports the Control Hub JSON line protocol (115200 baud):
  - {"evt":"sos","id":"PICO-001","lat":15.166793,"lon":76.850267,"fix":1,"rssi":-78,"snr":6.5,"count":1}
  - {"evt":"ack_pressed","id":"PICO-001","source":"button"}
  - {"evt":"hb","state":"idle",...}
And sends "ACK\n" back over USB when Acknowledge is clicked on the web dashboard!
"""

import json
import sys
import time
import urllib.request

try:
    import serial
except ImportError:
    serial = None

INGEST_URL = "http://127.0.0.1:5000/api/sos/ingest"
CMD_URL = "http://127.0.0.1:5000/api/hub/commands"


def post_json(url: str, payload: dict):
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=4) as resp:
        return json.loads(resp.read().decode("utf-8"))


def poll_commands(ser):
    try:
        with urllib.request.urlopen(CMD_URL, timeout=1.5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            for cmd in data.get("cmds", []):
                ser.write((cmd.strip() + "\n").encode("utf-8"))
                print("TX -> Pico:", cmd)
    except Exception:
        pass


def main():
    port = sys.argv[1] if len(sys.argv) > 1 else "/dev/ttyACM0"
    if serial is None:
        print("pyserial not installed. Run: .venv/bin/pip install pyserial")
        sys.exit(1)

    print(f"Control Hub Bridge listening on {port} @ 115200 baud -> {INGEST_URL}")
    last_cmd_poll = 0.0
    with serial.Serial(port, 115200, timeout=0.2) as ser:
        while True:
            raw = ser.readline().decode("utf-8", errors="ignore").strip()
            if raw:
                try:
                    msg = json.loads(raw)
                    evt = msg.get("evt")
                    if evt in ("sos", "ack_pressed"):
                        print("RX <- Pico:", msg)
                        res = post_json(INGEST_URL, msg)
                        print("Server:", "ACKED" if res.get("acked") else "OK")
                    elif evt in ("ready", "alarm_start", "ack_sent", "error"):
                        print("HUB:", msg)
                except json.JSONDecodeError:
                    print("RAW:", raw)
                except Exception as exc:
                    print("POST error:", exc)

            if time.time() - last_cmd_poll >= 0.5:
                last_cmd_poll = time.time()
                poll_commands(ser)


if __name__ == "__main__":
    main()

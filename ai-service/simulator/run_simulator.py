"""Async Python chaos & telemetry simulator for NightWatch (Member C).

Generates realistic English, Hindi, and Hinglish SOS bursts compatible with
docs/report.json (`POST /reports`) as well as direct `ai-service` validation.
"""

import argparse
import asyncio
from datetime import datetime, timedelta, timezone
import random
from typing import Any

import httpx

BASE_TIME = datetime(2026, 12, 18, 3, 40, 0, tzinfo=timezone.utc)

_PILEUP_TEXTS = [
    "gaadi mein aag lag gayi, bada accident at KM 42",
    "3 cars pileup near Jewar toll, fog very dense",
    "truck and car collided, someone trapped inside",
    "gadi phans gayi, injured people on road",
    "KM 42 ke paas teen gaadi takra gayi, aag lagi hai, ek banda phansa hai",
    "multiple vehicles crashed near toll, fire visible",
    "accident ho gaya KM 42, ghayal log hain",
    "pileup in heavy fog, cannot see anything",
]

_NOISE_TEXTS = [
    "testing hello",
    "traffic moving fine near sector 60",
    "wrong number",
]


def km_to_lat(km: float) -> float:
    """Match backend/src/seed-data.js corridor latitude mapping (~0.009 deg/km)."""
    return round(28.6 + (km - 38.0) * 0.009, 6)


def _iso_at(offset_seconds: int) -> str:
    return (BASE_TIME + timedelta(seconds=offset_seconds)).isoformat().replace("+00:00", "Z")


def build_scenario_reports(scenario: str, count: int = 300, seed: int = 42) -> list[dict[str, Any]]:
    """Build deterministic or randomized highway SOS payloads matching docs/report.json."""
    rng = random.Random(seed)
    reports: list[dict[str, Any]] = []

    if scenario in {"main_pileup", "all"}:
        for i, text in enumerate(_PILEUP_TEXTS):
            reports.append(
                {
                    "text": text,
                    "lat": round(km_to_lat(42.0) + i * 0.0003, 6),
                    "lon": 77.2,
                    "kmMarker": 42,
                    "direction": "UP",
                    "source": "TOLL_SENSOR" if i == 5 else ("VOICE" if i == 4 else "CALLER"),
                    "reporterId": f"sim-pileup-{i}",
                    "timestamp": _iso_at(i * 12),
                }
            )
        # Unrelated far report at KM 56
        reports.append(
            {
                "text": "minor fender bender near KM 56",
                "lat": km_to_lat(56.0),
                "lon": 77.2,
                "kmMarker": 56,
                "direction": "UP",
                "source": "CALLER",
                "reporterId": "sim-far-56",
                "timestamp": _iso_at(110),
            }
        )

    if scenario in {"two_crashes", "all"}:
        reports.extend(
            [
                {
                    "text": "truck overturned at KM 42 UP",
                    "lat": km_to_lat(42.0),
                    "lon": 77.2,
                    "kmMarker": 42,
                    "direction": "UP",
                    "source": "CALLER",
                    "reporterId": "sim-c1",
                    "timestamp": _iso_at(125),
                },
                {
                    "text": "two bikes collided near KM 43 UP",
                    "lat": km_to_lat(43.0),
                    "lon": 77.2,
                    "kmMarker": 43,
                    "direction": "UP",
                    "source": "APP",
                    "reporterId": "sim-c2",
                    "timestamp": _iso_at(140),
                },
                {
                    "text": "car hit divider at KM 42 opposite side",
                    "lat": km_to_lat(42.0),
                    "lon": 77.2002,
                    "kmMarker": 42,
                    "direction": "DOWN",
                    "source": "CALLER",
                    "reporterId": "sim-c3",
                    "timestamp": _iso_at(150),
                },
            ]
        )

    if scenario in {"voice_hinglish", "all"}:
        reports.extend(
            [
                {
                    "text": "दो कार टकरा गईं, आग लगी है, एक आदमी फंसा है",
                    "lat": km_to_lat(42.1),
                    "lon": 77.2005,
                    "kmMarker": 42,
                    "direction": "UP",
                    "source": "VOICE",
                    "reporterId": "sim-voice-hi",
                    "timestamp": _iso_at(160),
                },
                {
                    "text": "ag lagi hai bus mein, log ghayal hain KM 42",
                    "lat": km_to_lat(42.2),
                    "lon": 77.2008,
                    "kmMarker": 42,
                    "direction": "UP",
                    "source": "VOICE",
                    "reporterId": "sim-voice-hinglish",
                    "timestamp": _iso_at(175),
                },
            ]
        )

    if scenario == "stress_300":
        clusters = [
            (42.0, "UP", "pileup fire trapped near KM 42"),
            (56.0, "UP", "two cars collided near KM 56"),
            (42.0, "DOWN", "bus skid in fog KM 42 DOWN"),
            (72.0, "UP", "truck breakdown in dense fog KM 72"),
        ]
        sources = ["CALLER", "APP", "TOLL_SENSOR", "SIMULATOR", "VOICE"]
        for i in range(count):
            if i % 25 == 0:
                km = rng.choice([30.0, 65.0, 90.0])
                reports.append(
                    {
                        "text": rng.choice(_NOISE_TEXTS),
                        "lat": round(km_to_lat(km) + rng.uniform(-0.001, 0.001), 6),
                        "lon": round(77.2 + rng.uniform(-0.001, 0.001), 6),
                        "kmMarker": int(km),
                        "direction": rng.choice(["UP", "DOWN"]),
                        "source": "APP",
                        "reporterId": f"sim-stress-{i}",
                        "timestamp": _iso_at(i),
                    }
                )
            else:
                km, direction, template = clusters[i % len(clusters)]
                variant = rng.choice(_PILEUP_TEXTS) if km == 42.0 and direction == "UP" else template
                reports.append(
                    {
                        "text": variant,
                        "lat": round(km_to_lat(km) + rng.uniform(-0.003, 0.003), 6),
                        "lon": round(77.2 + rng.uniform(-0.002, 0.002), 6),
                        "kmMarker": int(km),
                        "direction": direction,
                        "source": sources[i % len(sources)],
                        "reporterId": f"sim-stress-{i}",
                        "timestamp": _iso_at(i),
                    }
                )

    return reports


async def send_reports_to_backend(
    base_url: str,
    api_key: str,
    reports: list[dict[str, Any]],
    concurrency: int = 10,
) -> dict[str, int]:
    """Send generated reports concurrently to Backend `POST /reports`."""
    sem = asyncio.Semaphore(concurrency)
    headers = {"content-type": "application/json", "x-api-key": api_key}
    counts = {"accepted": 0, "failed": 0}

    async with httpx.AsyncClient(timeout=15.0) as client:
        async def _post_one(payload: dict[str, Any]) -> None:
            async with sem:
                resp = await client.post(f"{base_url.rstrip('/')}/reports", headers=headers, json=payload)
                if resp.status_code in (200, 201, 202):
                    counts["accepted"] += 1
                else:
                    counts["failed"] += 1

        await asyncio.gather(*(_post_one(r) for r in reports))
    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description="NightWatch Python Highway Crash Simulator")
    parser.add_argument(
        "--scenario",
        choices=["main_pileup", "two_crashes", "voice_hinglish", "all", "stress_300"],
        default="main_pileup",
    )
    parser.add_argument("--count", type=int, default=300, help="Report count for stress_300 scenario")
    parser.add_argument("--base-url", default="http://localhost:3000", help="Backend API base URL")
    parser.add_argument("--api-key", default="simulator-key", help="x-api-key for POST /reports")
    parser.add_argument("--concurrency", type=int, default=10)
    parser.add_argument("--dry-run", action="store_true", help="Generate payloads without sending HTTP requests")
    args = parser.parse_args()

    reports = build_scenario_reports(args.scenario, count=args.count)
    if args.dry_run:
        print(f"Generated {len(reports)} reports for scenario={args.scenario} (dry-run)")
        return

    result = asyncio.run(
        send_reports_to_backend(args.base_url, args.api_key, reports, concurrency=args.concurrency)
    )
    print(f"Sent {len(reports)} reports -> accepted={result['accepted']} failed={result['failed']}")


if __name__ == "__main__":
    main()

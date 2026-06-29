"""Quick end-to-end smoke test without a server: drive the pipeline a few
cycles and assert every engine produces sane output."""
import asyncio

from app.services.pipeline import pipeline
from app.core.state import store


async def main():
    await pipeline.start()
    # Let several cycles run so OI-change/velocity have history.
    await asyncio.sleep(4.5)
    await pipeline.stop()

    snaps = store.all_snapshots()
    assert snaps, "No snapshots produced!"
    for s in snaps:
        print(f"\n=== {s.symbol} | spot={s.spot:.1f} src ===")
        print(f"  PCR={s.metrics.pcr}  MaxPain={s.metrics.max_pain}  "
              f"CallOI={s.metrics.total_call_oi:,} PutOI={s.metrics.total_put_oi:,}")
        print(f"  Heatmap cells={len(s.heatmap.cells)}  writers={len(s.writers)}  "
              f"zones={len(s.stop_loss_zones)}")
        print(f"  Cascade: {s.cascade.direction} {s.cascade.probability}%  "
              f"trigger={s.cascade.nearest_trigger}")
        print(f"  PremVelocity: straddle={s.premium_velocity.atm_straddle} "
              f"v={s.premium_velocity.straddle_velocity} regime={s.premium_velocity.decay_regime}")
        if s.writers:
            w = s.writers[0]
            print(f"  Top writer: {w.side.value} @ {w.strike} strength={w.strength} oi+={w.oi_buildup}")
        # sanity assertions
        assert len(s.heatmap.cells) > 0
        assert s.metrics.total_call_oi > 0 and s.metrics.total_put_oi > 0
        assert 0 <= s.cascade.probability <= 100
    print("\nSMOKE TEST PASSED [OK]")


if __name__ == "__main__":
    asyncio.run(main())

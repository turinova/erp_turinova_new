#!/usr/bin/env python3
"""Generate idempotent SQL to backfill nav_opg_receipts from a NAV PTGADAT Excel.

PTGADAT is daily Z-report aggregates (no tender split). Existing tételes OPG
receipts always win: only Budapest calendar days *before* the earliest OPG day
are seeded as one synthetic row per zárás.

Example:
  python3 modul-app/scripts/generate-ptgadat-opg-seed.py \\
    --xlsx nav-exports/_work/11421386_A00805499_2026_1_12_0000096839.xlsx \\
    --opg-csv /path/to/nav_opg_receipts_rows.csv \\
    --out nav-exports/_work/seed_ptgadat_opg_2026.sql
"""

from __future__ import annotations

import argparse
import csv
import re
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

try:
    import openpyxl
except ImportError as e:  # pragma: no cover
    raise SystemExit("openpyxl required: pip install openpyxl") from e

BP = ZoneInfo("Europe/Budapest")
DEFAULT_TENANT = "45dd7c02-28e9-4f4a-b74c-704f63437927"
DEFAULT_AP = "A00805499"


def parse_dts(s: str) -> datetime:
    s = s.strip()
    s = re.sub(r"\+00$", "+00:00", s)
    s = s.replace(" ", "T", 1)
    return datetime.fromisoformat(s)


def load_opg_days(opg_csv: Path) -> set:
    days: set = set()
    with opg_csv.open(encoding="utf-8") as f:
        for row in csv.DictReader(f):
            t = parse_dts(row["dts"])
            days.add(t.astimezone(BP).date())
    if not days:
        raise SystemExit(f"No OPG rows in {opg_csv}")
    return days


def load_ptgadat(xlsx: Path) -> list[dict]:
    wb = openpyxl.load_workbook(xlsx, read_only=True, data_only=True)
    rows: list[dict] = []
    for name in wb.sheetnames:
        for i, row in enumerate(wb[name].iter_rows(values_only=True)):
            if i == 0 or not row[1] or row[0] == "Összesen:":
                continue
            dt = row[3]
            if not hasattr(dt, "date"):
                continue
            local = dt.replace(tzinfo=BP) if dt.tzinfo is None else dt.astimezone(BP)
            rows.append(
                {
                    "d": dt.date(),
                    "z": int(row[2]),
                    "count": int(row[4] or 0),
                    "gross": float(row[6] or 0),
                    "dts": local,
                }
            )
    return rows


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--xlsx", type=Path, required=True, help="PTGADAT .xlsx")
    p.add_argument(
        "--opg-csv",
        type=Path,
        required=True,
        help="Supabase export of nav_opg_receipts (for cutoff)",
    )
    p.add_argument("--out", type=Path, required=True, help="Output .sql path")
    p.add_argument("--audit", type=Path, default=None, help="Optional audit CSV")
    p.add_argument("--tenant", default=DEFAULT_TENANT)
    p.add_argument("--ap", default=DEFAULT_AP)
    args = p.parse_args()

    opg_days = load_opg_days(args.opg_csv)
    cutoff = min(opg_days)
    all_ptg = load_ptgadat(args.xlsx)

    seed = [r for r in all_ptg if r["d"] < cutoff]
    skipped = [r for r in all_ptg if r["d"] >= cutoff]
    seed.sort(key=lambda r: (r["d"], r["z"]))

    if any(r["d"] in opg_days for r in seed):
        raise SystemExit("Internal error: seed day overlaps OPG")
    if len({r["z"] for r in seed}) != len(seed):
        raise SystemExit("Duplicate zárás sorszám in seed set")

    parts = []
    for r in seed:
        rno = f"PTGADAT-Z{r['z']}"
        parts.append(
            f"  ('{args.tenant}'::uuid, '{args.ap}', null, '{rno}', "
            f"'{r['dts'].isoformat()}'::timestamptz, {r['gross']:.2f}, 0, 0, '0')"
        )

    skip_gross = sum(r["gross"] for r in skipped)
    seed_gross = sum(r["gross"] for r in seed)

    sql = f"""-- PTGADAT → nav_opg_receipts backfill (daily Z synthetic rows)
-- Source: {args.xlsx.name}
-- Tenant: {args.tenant}
-- AP: {args.ap}
-- Cutoff: Budapest days < {cutoff.isoformat()} (existing tételes OPG wins from cutoff)
-- Rows: {len(seed)} | Gross Ft: {seed_gross:.2f}
-- Skipped overlap days: {len(skipped)} | Gross Ft skipped: {skip_gross:.2f}
-- pay_cash/pay_card = 0 (PTGADAT has no tender split). Árbevétel uses sum_gross÷1.27.
-- Idempotent upsert on (tenant_id, cash_register_id, receipt_no, dts).
-- Generate: python3 modul-app/scripts/generate-ptgadat-opg-seed.py

begin;

insert into public.nav_opg_receipts (
  tenant_id,
  cash_register_id,
  file_number,
  receipt_no,
  dts,
  sum_gross,
  pay_cash,
  pay_card,
  cnc
) values
{",\n".join(parts)}
on conflict (tenant_id, cash_register_id, receipt_no, dts) do update set
  sum_gross = excluded.sum_gross,
  pay_cash = excluded.pay_cash,
  pay_card = excluded.pay_card,
  cnc = excluded.cnc,
  file_number = excluded.file_number;

-- Guard: no PTGADAT synthetic rows on/after OPG cutoff
do $$
declare
  v_overlap int;
begin
  select count(*) into v_overlap
  from public.nav_opg_receipts
  where tenant_id = '{args.tenant}'::uuid
    and cash_register_id = '{args.ap}'
    and receipt_no like 'PTGADAT-Z%'
    and (dts at time zone 'Europe/Budapest')::date >= '{cutoff.isoformat()}'::date;
  if v_overlap > 0 then
    raise exception 'PTGADAT seed spilled into OPG cutoff window: % rows', v_overlap;
  end if;
end $$;

commit;
"""

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(sql, encoding="utf-8")
    print(f"wrote {args.out} ({args.out.stat().st_size} bytes)")
    print(f"cutoff={cutoff} seed={len(seed)} skipped={len(skipped)} gross={seed_gross:,.2f}")

    audit = args.audit or args.out.with_name(args.out.stem + "_audit.csv")
    with audit.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(
            [
                "budapest_day",
                "zaras_sorszam",
                "receipt_no",
                "dts",
                "sum_gross",
                "nyugta_db_hint",
            ]
        )
        for r in seed:
            w.writerow(
                [
                    r["d"].isoformat(),
                    r["z"],
                    f"PTGADAT-Z{r['z']}",
                    r["dts"].isoformat(),
                    f"{r['gross']:.2f}",
                    r["count"],
                ]
            )
    print(f"wrote {audit}")


if __name__ == "__main__":
    main()

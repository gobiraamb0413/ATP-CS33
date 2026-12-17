import fs from "fs/promises";
import path from "path";
import ExcelJS from "exceljs";

/**
 * Deterministic PRNG (Mulberry32) so synthetic sample datasets are 100% reproducible
 * across machines and contain zero private or real customer information.
 */
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SYNTHETIC_PREFIXES = [
  "Nimbus",
  "Vertex",
  "Kinetix",
  "Stratos",
  "Pulse",
  "Vector",
  "Quant",
  "Aether",
  "Cobalt",
  "Helix",
  "Prism",
  "Zenith",
];

const SYNTHETIC_SUFFIXES = [
  "Systems",
  "Cloud",
  "Labs",
  "Ops",
  "Analytics",
  "Flow",
  "Works",
  "Grid",
  "Stack",
  "Metrics",
];

export async function generateAllFixtures(outputDir: string = path.resolve(process.cwd(), "fixtures")) {
  await fs.mkdir(outputDir, { recursive: true });
  const rng = createSeededRng(20263302);

  const billingRows: Array<Record<string, string | number>> = [];
  const usageRows: Array<Record<string, string | number | null>> = [];

  const tiers = ["Enterprise", "Growth", "Starter"] as const;
  const regions = ["EU", "NA", "APAC"] as const;
  const months = ["2026-09", "2026-10"] as const;

  for (let i = 1; i <= 60; i++) {
    const acctNum = String(i).padStart(3, "0");
    const accountId = `ACCT-${acctNum}`;
    const companyName = `${SYNTHETIC_PREFIXES[i % SYNTHETIC_PREFIXES.length]}${SYNTHETIC_SUFFIXES[i % SYNTHETIC_SUFFIXES.length]}-${acctNum}`;
    const tier = i <= 22 ? tiers[0] : i <= 44 ? tiers[1] : tiers[2];
    const region = regions[i % regions.length];

    const baseSeats =
      tier === "Enterprise"
        ? 80 + Math.floor(rng() * 70)
        : tier === "Growth"
          ? 25 + Math.floor(rng() * 35)
          : 8 + Math.floor(rng() * 12);

    const pricePerSeat = tier === "Enterprise" ? 45 : tier === "Growth" ? 32 : 20;
    const baseMrr = baseSeats * pricePerSeat;

    for (const month of months) {
      const recordKey = `${accountId}::${month}`;
      const isQ4ImpactedCohort = month === "2026-10" && tier === "Enterprise" && (region === "EU" || region === "NA") && i <= 16;

      const webhookFailures = isQ4ImpactedCohort
        ? 5 + Math.floor(rng() * 7)
        : Math.floor(rng() * 2);

      const maxTicketOpenDays = isQ4ImpactedCohort
        ? 11 + Math.floor(rng() * 9)
        : Math.floor(rng() * 5);

      const utilizationRatio = isQ4ImpactedCohort
        ? Number((0.22 + rng() * 0.16).toFixed(2))
        : Number((0.72 + rng() * 0.23).toFixed(2));

      const activeSeats = Math.max(1, Math.round(baseSeats * utilizationRatio));
      const weeklyApiCalls = isQ4ImpactedCohort
        ? Math.round(activeSeats * (45 + rng() * 35))
        : Math.round(activeSeats * (190 + rng() * 90));

      const npsScore = isQ4ImpactedCohort
        ? 18 + Math.floor(rng() * 22)
        : 58 + Math.floor(rng() * 32);

      const netMrrChange = isQ4ImpactedCohort
        ? -Math.round(baseMrr * (0.28 + rng() * 0.22))
        : Math.round(baseMrr * (-0.02 + rng() * 0.11));

      const currentMrr = Math.max(0, baseMrr + netMrrChange);
      const churnRiskFlag = isQ4ImpactedCohort || utilizationRatio < 0.38 ? 1 : 0;

      // Introduce realistic, deterministic data-quality issues in raw CSV
      let formattedTier: string = tier;
      if (month === "2026-09" && (i === 3 || i === 11)) formattedTier = `  ${tier.toLowerCase()} `;
      if (month === "2026-10" && (i === 7 || i === 19)) formattedTier = tier.toUpperCase();
      if (month === "2026-10" && (i === 25 || i === 33)) formattedTier = `${tier}  `;

      const mrrCell: string | number =
        month === "2026-09" && (i === 5 || i === 18 || i === 29 || i === 41 || i === 52)
          ? ""
          : currentMrr;

      const seatsCell: number =
        month === "2026-09" && (i === 9 || i === 47) ? 9999 : baseSeats;

      billingRows.push({
        record_key: recordKey,
        account_id: accountId,
        snapshot_month: month,
        company_name: companyName,
        plan_tier: formattedTier,
        region,
        licensed_seats: seatsCell,
        monthly_mrr_usd: mrrCell,
        net_mrr_change_usd: netMrrChange,
        churn_risk_flag: churnRiskFlag,
      });

      // Introduce realistic minor hygiene defects in XLSX
      const xlsxRecordKey = month === "2026-10" && (i === 4 || i === 12) ? `${recordKey} ` : recordKey;
      const xlsxNps: number | null = month === "2026-09" && (i === 8 || i === 21 || i === 37 || i === 50) ? null : npsScore;

      usageRows.push({
        record_key: xlsxRecordKey,
        account_id: accountId,
        snapshot_month: month,
        active_seats_30d: activeSeats,
        seat_utilization_pct: Number((utilizationRatio * 100).toFixed(1)),
        weekly_api_calls: weeklyApiCalls,
        webhook_failure_count: webhookFailures,
        max_ticket_open_days: maxTicketOpenDays,
        nps_score: xlsxNps,
      });
    }
  }

  // Append 3 exact duplicate rows to billing CSV to test duplicate detection & deduplication
  billingRows.push({ ...billingRows[0] });
  billingRows.push({ ...billingRows[14] });
  billingRows.push({ ...billingRows[32] });

  // 1. Write CSV fixture
  const csvHeaders = [
    "record_key",
    "account_id",
    "snapshot_month",
    "company_name",
    "plan_tier",
    "region",
    "licensed_seats",
    "monthly_mrr_usd",
    "net_mrr_change_usd",
    "churn_risk_flag",
  ];
  const csvLines = [
    csvHeaders.join(","),
    ...billingRows.map((row) =>
      csvHeaders
        .map((h) => {
          const val = row[h];
          const str = val === undefined || val === null ? "" : String(val);
          return str.includes(",") || str.includes('"') ? `"${str.replace(/"/g, '""')}"` : str;
        })
        .join(",")
    ),
  ];
  const csvPath = path.join(outputDir, "saas_accounts_billing.csv");
  await fs.writeFile(csvPath, csvLines.join("\n") + "\n", "utf8");

  // 2. Write multi-sheet XLSX fixture
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "DevConcord Synthetic Fixture Generator";
  workbook.created = new Date("2026-11-01T00:00:00.000Z");

  const usageSheet = workbook.addWorksheet("Usage_And_Support");
  usageSheet.columns = [
    { header: "record_key", key: "record_key", width: 22 },
    { header: "account_id", key: "account_id", width: 14 },
    { header: "snapshot_month", key: "snapshot_month", width: 16 },
    { header: "active_seats_30d", key: "active_seats_30d", width: 18 },
    { header: "seat_utilization_pct", key: "seat_utilization_pct", width: 20 },
    { header: "weekly_api_calls", key: "weekly_api_calls", width: 18 },
    { header: "webhook_failure_count", key: "webhook_failure_count", width: 22 },
    { header: "max_ticket_open_days", key: "max_ticket_open_days", width: 22 },
    { header: "nps_score", key: "nps_score", width: 12 },
  ];
  usageRows.forEach((r) => usageSheet.addRow(r));

  const dictSheet = workbook.addWorksheet("Data_Dictionary");
  dictSheet.columns = [
    { header: "column_name", key: "column_name", width: 24 },
    { header: "description", key: "description", width: 60 },
  ];
  dictSheet.addRow({
    column_name: "record_key",
    description: "Composite join key matching saas_accounts_billing.csv (account_id::snapshot_month)",
  });
  dictSheet.addRow({
    column_name: "seat_utilization_pct",
    description: "Percentage of licensed seats active in trailing 30 days (0-100)",
  });
  dictSheet.addRow({
    column_name: "webhook_failure_count",
    description: "Count of critical integration webhook delivery errors in snapshot month",
  });
  dictSheet.addRow({
    column_name: "max_ticket_open_days",
    description: "Age in days of longest unresolved customer support ticket",
  });

  const xlsxPath = path.join(outputDir, "product_usage_support.xlsx");
  await workbook.xlsx.writeFile(xlsxPath);

  return {
    csvPath,
    xlsxPath,
    billingRowCount: billingRows.length,
    usageRowCount: usageRows.length,
  };
}

const isDirectRun =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith("generateFixtures.ts");

if (isDirectRun) {
  generateAllFixtures()
    .then((res) => {
      console.log(
        `Generated synthetic fixtures:\n- ${res.csvPath} (${res.billingRowCount} rows)\n- ${res.xlsxPath} (${res.usageRowCount} rows across 2 worksheets)`
      );
    })
    .catch((err) => {
      console.error("Failed to generate fixtures:", err);
      process.exit(1);
    });
}

import { Router } from "express";
import { z } from "zod";
import type { FileRepository } from "../storage/repository";
import { AppError } from "../utils/errors";
import {
  renderBriefAsMarkdown,
  renderBriefAsPrintableHtml,
} from "../orchestration/briefGenerator";

const ExportFormatSchema = z.enum(["md", "json", "html"]);

export function createBriefsRouter(repo: FileRepository): Router {
  const router = Router();

  // List persisted Business Action Briefs
  router.get("/briefs", async (_req, res, next) => {
    try {
      const briefs = await repo.listBriefs();
      res.json({ briefs });
    } catch (err) {
      next(err);
    }
  });

  // Retrieve a single Business Action Brief JSON
  router.get("/briefs/:briefId", async (req, res, next) => {
    try {
      const brief = await repo.getBrief(req.params.briefId);
      if (!brief) {
        throw new AppError(
          "BRIEF_NOT_FOUND",
          `Business Action Brief '${req.params.briefId}' not found.`,
          404
        );
      }
      res.json({ brief });
    } catch (err) {
      next(err);
    }
  });

  // Export Business Action Brief as Markdown (.md), JSON (.json), or Printable HTML/PDF (.html)
  router.get("/briefs/:briefId/export", async (req, res, next) => {
    try {
      const brief = await repo.getBrief(req.params.briefId);
      if (!brief) {
        throw new AppError(
          "BRIEF_NOT_FOUND",
          `Business Action Brief '${req.params.briefId}' not found.`,
          404
        );
      }

      const rawFormat = typeof req.query.format === "string" ? req.query.format.toLowerCase() : "md";
      const parsedFmt = ExportFormatSchema.safeParse(rawFormat);
      if (!parsedFmt.success) {
        throw new AppError(
          "INVALID_EXPORT_FORMAT",
          `Unsupported export format '${rawFormat}'. Supported formats: md, json, html.`,
          400,
          { allowedFormats: ["md", "json", "html"] }
        );
      }

      const fmt = parsedFmt.data;
      const inlineView = req.query.inline === "1" || req.query.inline === "true";

      if (fmt === "md") {
        const md = renderBriefAsMarkdown(brief);
        res.setHeader("Content-Type", "text/markdown; charset=utf-8");
        res.setHeader(
          "Content-Disposition",
          `${inlineView ? "inline" : "attachment"}; filename="devconcord-brief-${brief.briefId}.md"`
        );
        res.send(md);
        return;
      }

      if (fmt === "html") {
        const html = renderBriefAsPrintableHtml(brief);
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.setHeader(
          "Content-Disposition",
          `${inlineView ? "inline" : "attachment"}; filename="devconcord-brief-${brief.briefId}.html"`
        );
        res.send(html);
        return;
      }

      // JSON Audit Export (includes linked RootCauseRun evidence & stage lineage if available)
      const parentRun = await repo.getRun(brief.runId);
      const bundle = {
        brief,
        evidenceLedger: parentRun?.evidenceLedger || [],
        critiqueSummary: parentRun?.critiqueSummary || null,
        stageTraces: parentRun?.stageTraces || [],
      };
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `${inlineView ? "inline" : "attachment"}; filename="devconcord-brief-${brief.briefId}.json"`
      );
      res.send(JSON.stringify(bundle, null, 2));
    } catch (err) {
      next(err);
    }
  });

  return router;
}

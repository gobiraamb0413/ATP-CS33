import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import {
  SafeIdSchema,
  DatasetRecord,
  PrimitiveCell,
  SemanticFieldMapping,
  AnalysisResult,
  RootCauseRunRecord,
  BusinessActionBrief,
} from "../../shared/contracts";
import { AppError } from "../utils/errors";

export interface StoredVersionPayload {
  versionId: string;
  datasetId: string;
  versionNumber: number;
  columnNames: string[];
  rows: Record<string, PrimitiveCell>[];
}

export class FileRepository {
  private readonly baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = path.resolve(baseDir);
  }

  private assertSafeId(id: string, label: string = "id"): string {
    const parsed = SafeIdSchema.safeParse(id);
    if (!parsed.success) {
      throw new AppError("INVALID_IDENTIFIER", `Invalid ${label} format.`, 400, {
        label,
      });
    }
    return parsed.data;
  }

  private resolveSafePath(...segments: string[]): string {
    const resolved = path.resolve(this.baseDir, ...segments);
    const normalizedBase = this.baseDir.endsWith(path.sep)
      ? this.baseDir
      : this.baseDir + path.sep;
    if (resolved !== this.baseDir && !resolved.startsWith(normalizedBase)) {
      throw new AppError("PATH_TRAVERSAL_BLOCKED", "Unsafe storage path rejected.", 400);
    }
    return resolved;
  }

  public async ensureStructure(): Promise<void> {
    const subdirs = ["datasets", "versions", "raw", "mappings", "analyses", "runs", "briefs"];
    await fs.mkdir(this.baseDir, { recursive: true });
    await Promise.all(
      subdirs.map((sub) => fs.mkdir(this.resolveSafePath(sub), { recursive: true }))
    );
  }

  public async saveRawUpload(datasetId: string, ext: "csv" | "xlsx", buffer: Buffer): Promise<void> {
    const safeId = this.assertSafeId(datasetId, "datasetId");
    await this.ensureStructure();
    const target = this.resolveSafePath("raw", `${safeId}.${ext}`);
    await fs.writeFile(target, buffer);
  }

  public async getRawUpload(datasetId: string, ext: "csv" | "xlsx"): Promise<Buffer | null> {
    const safeId = this.assertSafeId(datasetId, "datasetId");
    try {
      return await fs.readFile(this.resolveSafePath("raw", `${safeId}.${ext}`));
    } catch (err: any) {
      if (err && err.code === "ENOENT") return null;
      throw err;
    }
  }

  public async checkHealth(): Promise<boolean> {
    try {
      await this.ensureStructure();
      const probeFile = this.resolveSafePath(`.health_${crypto.randomUUID()}.tmp`);
      await fs.writeFile(probeFile, "ok", "utf8");
      await fs.unlink(probeFile);
      return true;
    } catch {
      return false;
    }
  }

  private async writeJsonAtomic(targetPath: string, data: unknown): Promise<void> {
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    const tempPath = `${targetPath}.${crypto.randomUUID()}.tmp`;
    await fs.writeFile(tempPath, JSON.stringify(data, null, 2), "utf8");
    await fs.rename(tempPath, targetPath);
  }

  private async readJsonOrNull<T>(targetPath: string): Promise<T | null> {
    try {
      const content = await fs.readFile(targetPath, "utf8");
      return JSON.parse(content) as T;
    } catch (err: any) {
      if (err && err.code === "ENOENT") {
        return null;
      }
      throw err;
    }
  }

  private async listJsonCollection<T>(collectionDir: string): Promise<T[]> {
    await this.ensureStructure();
    const dirPath = this.resolveSafePath(collectionDir);
    const entries = await fs.readdir(dirPath);
    const jsonFiles = entries.filter((f) => f.endsWith(".json"));
    const loaded: Array<T | null> = [];
    for (const file of jsonFiles) {
      const item = await this.readJsonOrNull<T>(path.join(dirPath, file));
      loaded.push(item);
    }
    return loaded.filter((item): item is Exclude<T, null> & T => item !== null);
  }

  // --- Datasets & Immutable Versions ---
  public async saveDataset(record: DatasetRecord): Promise<void> {
    const safeId = this.assertSafeId(record.datasetId, "datasetId");
    await this.writeJsonAtomic(this.resolveSafePath("datasets", `${safeId}.json`), record);
  }

  public async getDataset(datasetId: string): Promise<DatasetRecord | null> {
    const safeId = this.assertSafeId(datasetId, "datasetId");
    return this.readJsonOrNull<DatasetRecord>(this.resolveSafePath("datasets", `${safeId}.json`));
  }

  public async listDatasets(): Promise<DatasetRecord[]> {
    const list = await this.listJsonCollection<DatasetRecord>("datasets");
    return list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  public async saveVersionRows(payload: StoredVersionPayload): Promise<void> {
    const safeVersionId = this.assertSafeId(payload.versionId, "versionId");
    await this.writeJsonAtomic(
      this.resolveSafePath("versions", `${safeVersionId}.json`),
      payload
    );
  }

  public async getVersionRows(versionId: string): Promise<StoredVersionPayload | null> {
    const safeVersionId = this.assertSafeId(versionId, "versionId");
    return this.readJsonOrNull<StoredVersionPayload>(
      this.resolveSafePath("versions", `${safeVersionId}.json`)
    );
  }

  // --- Semantic Field Mappings ---
  public async saveMapping(mapping: SemanticFieldMapping): Promise<void> {
    const safeId = this.assertSafeId(mapping.mappingId, "mappingId");
    await this.writeJsonAtomic(this.resolveSafePath("mappings", `${safeId}.json`), mapping);
  }

  public async getMapping(mappingId: string): Promise<SemanticFieldMapping | null> {
    const safeId = this.assertSafeId(mappingId, "mappingId");
    return this.readJsonOrNull<SemanticFieldMapping>(
      this.resolveSafePath("mappings", `${safeId}.json`)
    );
  }

  public async listMappingsForDataset(datasetId: string): Promise<SemanticFieldMapping[]> {
    this.assertSafeId(datasetId, "datasetId");
    const all = await this.listJsonCollection<SemanticFieldMapping>("mappings");
    return all
      .filter((m) => m.datasetId === datasetId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  // --- Deterministic Analyses ---
  public async saveAnalysis(analysis: AnalysisResult): Promise<void> {
    const safeId = this.assertSafeId(analysis.analysisId, "analysisId");
    await this.writeJsonAtomic(this.resolveSafePath("analyses", `${safeId}.json`), analysis);
  }

  public async getAnalysis(analysisId: string): Promise<AnalysisResult | null> {
    const safeId = this.assertSafeId(analysisId, "analysisId");
    return this.readJsonOrNull<AnalysisResult>(
      this.resolveSafePath("analyses", `${safeId}.json`)
    );
  }

  public async listAnalysesForDataset(datasetId: string): Promise<AnalysisResult[]> {
    this.assertSafeId(datasetId, "datasetId");
    const all = await this.listJsonCollection<AnalysisResult>("analyses");
    return all
      .filter((a) => a.datasetId === datasetId)
      .sort((a, b) => b.computedAt.localeCompare(a.computedAt));
  }

  // --- RootCause Orchestration Runs ---
  public async saveRun(run: RootCauseRunRecord): Promise<void> {
    const safeId = this.assertSafeId(run.runId, "runId");
    await this.writeJsonAtomic(this.resolveSafePath("runs", `${safeId}.json`), run);
  }

  public async getRun(runId: string): Promise<RootCauseRunRecord | null> {
    const safeId = this.assertSafeId(runId, "runId");
    return this.readJsonOrNull<RootCauseRunRecord>(this.resolveSafePath("runs", `${safeId}.json`));
  }

  public async listRuns(): Promise<RootCauseRunRecord[]> {
    const list = await this.listJsonCollection<RootCauseRunRecord>("runs");
    return list.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  // --- Business Action Briefs ---
  public async saveBrief(brief: BusinessActionBrief): Promise<void> {
    const safeId = this.assertSafeId(brief.briefId, "briefId");
    await this.writeJsonAtomic(this.resolveSafePath("briefs", `${safeId}.json`), brief);
  }

  public async getBrief(briefId: string): Promise<BusinessActionBrief | null> {
    const safeId = this.assertSafeId(briefId, "briefId");
    return this.readJsonOrNull<BusinessActionBrief>(
      this.resolveSafePath("briefs", `${safeId}.json`)
    );
  }

  public async listBriefs(): Promise<BusinessActionBrief[]> {
    const list = await this.listJsonCollection<BusinessActionBrief>("briefs");
    return list.sort((a, b) => b.generatedAt.localeCompare(a.generatedAt));
  }
}

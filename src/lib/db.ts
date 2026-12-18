import { createClient, Client } from "@libsql/client";
import fs from "node:fs";
import path from "node:path";
import { nanoid } from "nanoid";
import {
  ChatMessage,
  Project,
  ProjectDetail,
  ProjectVersion,
  WorkspaceMode,
} from "./types";
import { SEED_PROJECTS } from "./seed-projects";

let clientInstance: Client | null = null;
let initPromise: Promise<void> | null = null;

function resolveDatabaseUrl(): string {
  const envUrl = process.env.DATABASE_URL?.trim();
  if (envUrl && !envUrl.startsWith("file:./")) {
    return envUrl;
  }
  // On Vercel serverless without Turso configured yet, fallback to writable /tmp
  if (process.env.VERCEL) {
    return "file:/tmp/atoms.db";
  }
  const dataDir = path.join(process.cwd(), "data");
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const dbFile = path.join(dataDir, "atoms.db");
  return `file:${dbFile}`;
}

export function getDbClient(): Client {
  if (!clientInstance) {
    const url = resolveDatabaseUrl();
    const authToken = process.env.DATABASE_AUTH_TOKEN?.trim() || undefined;
    clientInstance = createClient({
      url,
      authToken,
    });
  }
  return clientInstance;
}

export async function ensureDbInitialized(): Promise<Client> {
  const db = getDbClient();
  if (!initPromise) {
    initPromise = (async () => {
      await db.executeMultiple(`
        CREATE TABLE IF NOT EXISTS projects (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL DEFAULT 'Website',
          mode TEXT NOT NULL DEFAULT 'team',
          theme TEXT NOT NULL DEFAULT 'atoms-blue',
          is_public INTEGER NOT NULL DEFAULT 1,
          is_featured INTEGER NOT NULL DEFAULT 0,
          published_slug TEXT,
          published_version_id TEXT,
          current_version_id TEXT,
          remixed_from_id TEXT,
          view_count INTEGER NOT NULL DEFAULT 0,
          remix_count INTEGER NOT NULL DEFAULT 0,
          seo_title TEXT NOT NULL DEFAULT '',
          seo_description TEXT NOT NULL DEFAULT '',
          author_name TEXT NOT NULL DEFAULT 'Builder',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS project_versions (
          id TEXT PRIMARY KEY,
          project_id TEXT NOT NULL,
          version_number INTEGER NOT NULL,
          title TEXT NOT NULL,
          summary TEXT NOT NULL DEFAULT '',
          files_json TEXT NOT NULL,
          entry_file TEXT NOT NULL DEFAULT 'src/App.tsx',
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS chat_messages (
          id TEXT PRIMARY KEY,
          project_id TEXT NOT NULL,
          role TEXT NOT NULL,
          agent_id TEXT,
          content TEXT NOT NULL,
          steps_json TEXT,
          artifact_json TEXT,
          visual_pins_json TEXT,
          version_id TEXT,
          version_number INTEGER,
          created_at TEXT NOT NULL,
          seq INTEGER
        );

        CREATE TABLE IF NOT EXISTS meta_kv (
          k TEXT PRIMARY KEY,
          v TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_versions_project ON project_versions(project_id, version_number);
        CREATE INDEX IF NOT EXISTS idx_messages_project ON chat_messages(project_id, seq);
        CREATE INDEX IF NOT EXISTS idx_projects_slug ON projects(published_slug);
      `);

      const seedVerRes = await db.execute({
        sql: "SELECT v FROM meta_kv WHERE k = 'seed_version'",
        args: [],
      });
      const currentSeedVer = seedVerRes.rows[0]?.v
        ? String(seedVerRes.rows[0].v)
        : "";
      const needsBilingualUpgrade = currentSeedVer !== "v2_bilingual";

      // Seed or upgrade showcase projects idempotently
      for (const bundle of SEED_PROJECTS) {
        const existing = await db.execute({
          sql: "SELECT id FROM projects WHERE id = ?",
          args: [bundle.project.id],
        });

        const p = bundle.project;
        if (existing.rows.length > 0) {
          if (needsBilingualUpgrade) {
            await db.execute({
              sql: `UPDATE projects SET title = ?, description = ?, seo_title = ?, seo_description = ? WHERE id = ?`,
              args: [p.title, p.description, p.seoTitle, p.seoDescription, p.id],
            });
            for (const v of bundle.versions) {
              await db.execute({
                sql: `UPDATE project_versions SET title = ?, summary = ?, files_json = ? WHERE id = ?`,
                args: [v.title, v.summary, JSON.stringify(v.files), v.id],
              });
              // Also upgrade untouched v1 remixes of this showcase project so open remix tabs get bilingual UI immediately!
              await db.execute({
                sql: `UPDATE project_versions
                      SET files_json = ?
                      WHERE version_number = 1
                        AND project_id IN (
                          SELECT id FROM projects
                          WHERE remixed_from_id = ?
                            AND (SELECT COUNT(*) FROM project_versions pv2 WHERE pv2.project_id = projects.id) = 1
                        )`,
                args: [JSON.stringify(v.files), p.id],
              });
            }
            await db.execute({
              sql: "DELETE FROM chat_messages WHERE project_id = ?",
              args: [p.id],
            });
            let seq = 1;
            for (const m of bundle.messages) {
              await db.execute({
                sql: `INSERT INTO chat_messages (
                  id, project_id, role, agent_id, content, steps_json, artifact_json,
                  visual_pins_json, version_id, version_number, created_at, seq
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                args: [
                  m.id,
                  m.projectId,
                  m.role,
                  m.agentId ?? null,
                  m.content,
                  m.steps ? JSON.stringify(m.steps) : null,
                  m.artifact ? JSON.stringify(m.artifact) : null,
                  m.visualPins ? JSON.stringify(m.visualPins) : null,
                  m.versionId ?? null,
                  m.versionNumber ?? null,
                  m.createdAt,
                  seq++,
                ],
              });
            }
          }
          continue;
        }
        await db.execute({
          sql: `INSERT INTO projects (
            id, title, description, category, mode, theme, is_public, is_featured,
            published_slug, published_version_id, current_version_id, remixed_from_id,
            view_count, remix_count, seo_title, seo_description, author_name, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            p.id,
            p.title,
            p.description,
            p.category,
            p.mode,
            p.theme,
            p.isPublic ? 1 : 0,
            p.isFeatured ? 1 : 0,
            p.publishedSlug,
            p.publishedVersionId,
            p.currentVersionId,
            p.remixedFromId,
            p.viewCount,
            p.remixCount,
            p.seoTitle,
            p.seoDescription,
            p.authorName,
            p.createdAt,
            p.updatedAt,
          ],
        });

        for (const v of bundle.versions) {
          await db.execute({
            sql: `INSERT INTO project_versions (
              id, project_id, version_number, title, summary, files_json, entry_file, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            args: [
              v.id,
              v.projectId,
              v.versionNumber,
              v.title,
              v.summary,
              JSON.stringify(v.files),
              v.entryFile,
              v.createdAt,
            ],
          });
        }

        let seq = 1;
        for (const m of bundle.messages) {
          await db.execute({
            sql: `INSERT INTO chat_messages (
              id, project_id, role, agent_id, content, steps_json, artifact_json,
              visual_pins_json, version_id, version_number, created_at, seq
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            args: [
              m.id,
              m.projectId,
              m.role,
              m.agentId ?? null,
              m.content,
              m.steps ? JSON.stringify(m.steps) : null,
              m.artifact ? JSON.stringify(m.artifact) : null,
              m.visualPins ? JSON.stringify(m.visualPins) : null,
              m.versionId ?? null,
              m.versionNumber ?? null,
              m.createdAt,
              seq++,
            ],
          });
        }
      }

      if (needsBilingualUpgrade) {
        await db.execute({
          sql: "INSERT OR REPLACE INTO meta_kv (k, v) VALUES ('seed_version', 'v2_bilingual')",
          args: [],
        });
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
  return db;
}

function rowToProject(row: Record<string, unknown>): Project {
  return {
    id: String(row.id),
    title: String(row.title),
    description: String(row.description ?? ""),
    category: String(row.category ?? "Website"),
    mode: (row.mode as WorkspaceMode) || "team",
    theme: String(row.theme ?? "atoms-blue"),
    isPublic: Boolean(Number(row.is_public)),
    isFeatured: Boolean(Number(row.is_featured)),
    publishedSlug: row.published_slug ? String(row.published_slug) : null,
    publishedVersionId: row.published_version_id ? String(row.published_version_id) : null,
    currentVersionId: row.current_version_id ? String(row.current_version_id) : null,
    remixedFromId: row.remixed_from_id ? String(row.remixed_from_id) : null,
    viewCount: Number(row.view_count ?? 0),
    remixCount: Number(row.remix_count ?? 0),
    seoTitle: String(row.seo_title ?? ""),
    seoDescription: String(row.seo_description ?? ""),
    authorName: String(row.author_name ?? "Builder"),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function rowToVersion(row: Record<string, unknown>): ProjectVersion {
  let files: Record<string, string> = {};
  try {
    files = JSON.parse(String(row.files_json || "{}"));
  } catch {
    files = {};
  }
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    versionNumber: Number(row.version_number),
    title: String(row.title),
    summary: String(row.summary ?? ""),
    files,
    entryFile: String(row.entry_file ?? "src/App.tsx"),
    createdAt: String(row.created_at),
  };
}

function rowToMessage(row: Record<string, unknown>): ChatMessage {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    role: row.role === "user" ? "user" : "agent",
    agentId: row.agent_id ? (String(row.agent_id) as ChatMessage["agentId"]) : undefined,
    content: String(row.content ?? ""),
    steps: row.steps_json ? JSON.parse(String(row.steps_json)) : undefined,
    artifact: row.artifact_json ? JSON.parse(String(row.artifact_json)) : undefined,
    visualPins: row.visual_pins_json ? JSON.parse(String(row.visual_pins_json)) : undefined,
    versionId: row.version_id ? String(row.version_id) : undefined,
    versionNumber:
      row.version_number !== null && row.version_number !== undefined
        ? Number(row.version_number)
        : undefined,
    createdAt: String(row.created_at),
  };
}

export async function listProjects(): Promise<Project[]> {
  const db = await ensureDbInitialized();
  const res = await db.execute(
    "SELECT * FROM projects ORDER BY is_featured ASC, updated_at DESC LIMIT 50"
  );
  // Put user-created recent projects first, followed by featured showcase projects
  return res.rows.map((r) => rowToProject(r as Record<string, unknown>));
}

export async function getProjectDetail(projectId: string): Promise<ProjectDetail | null> {
  const db = await ensureDbInitialized();
  const projRes = await db.execute({
    sql: "SELECT * FROM projects WHERE id = ?",
    args: [projectId],
  });
  if (projRes.rows.length === 0) return null;

  const project = rowToProject(projRes.rows[0] as Record<string, unknown>);

  const [verRes, msgRes] = await Promise.all([
    db.execute({
      sql: "SELECT * FROM project_versions WHERE project_id = ? ORDER BY version_number DESC",
      args: [projectId],
    }),
    db.execute({
      sql: "SELECT * FROM chat_messages WHERE project_id = ? ORDER BY seq ASC, created_at ASC",
      args: [projectId],
    }),
  ]);

  const versions = verRes.rows.map((r) => rowToVersion(r as Record<string, unknown>));
  const messages = msgRes.rows.map((r) => rowToMessage(r as Record<string, unknown>));
  const currentVersion =
    versions.find((v) => v.id === project.currentVersionId) || versions[0] || null;

  return {
    ...project,
    versions,
    messages,
    currentVersion,
  };
}

export async function createProject(input: {
  title: string;
  description?: string;
  category?: string;
  mode?: WorkspaceMode;
  theme?: string;
}): Promise<Project> {
  const db = await ensureDbInitialized();
  const id = `proj-${nanoid(8)}`;
  const now = new Date().toISOString();
  const title = input.title.trim() || "Untitled App";
  const description = input.description?.trim() || "";
  const category = input.category || "Website";
  const mode = input.mode || "team";
  const theme = input.theme || "atoms-blue";

  await db.execute({
    sql: `INSERT INTO projects (
      id, title, description, category, mode, theme, is_public, is_featured,
      published_slug, published_version_id, current_version_id, remixed_from_id,
      view_count, remix_count, seo_title, seo_description, author_name, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, 0, NULL, NULL, NULL, NULL, 1, 0, ?, ?, 'Builder', ?, ?)`,
    args: [id, title, description, category, mode, theme, title, description, now, now],
  });

  const created = await db.execute({ sql: "SELECT * FROM projects WHERE id = ?", args: [id] });
  return rowToProject(created.rows[0] as Record<string, unknown>);
}

export async function remixProject(
  sourceProjectId: string,
  customTitle?: string,
  locale: "zh" | "en" = "zh"
): Promise<ProjectDetail | null> {
  const db = await ensureDbInitialized();
  const source = await getProjectDetail(sourceProjectId);
  if (!source) return null;

  const isZh = locale === "zh";
  const newId = `proj-${nanoid(8)}`;
  const now = new Date().toISOString();
  const baseName = source.title.split("—")[0].trim();
  const newTitle =
    customTitle?.trim() ||
    (isZh ? `${baseName}（复刻）` : `${baseName} (Remix)`);

  let newVersionId: string | null = null;
  if (source.currentVersion) {
    newVersionId = `ver-${nanoid(8)}`;
    await db.execute({
      sql: `INSERT INTO project_versions (
        id, project_id, version_number, title, summary, files_json, entry_file, created_at
      ) VALUES (?, ?, 1, ?, ?, ?, ?, ?)`,
      args: [
        newVersionId,
        newId,
        isZh
          ? `Version 1: 复刻自 ${source.title}`
          : `Version 1: Remixed from ${source.title}`,
        source.currentVersion.summary,
        JSON.stringify(source.currentVersion.files),
        source.currentVersion.entryFile,
        now,
      ],
    });
  }

  await db.execute({
    sql: `INSERT INTO projects (
      id, title, description, category, mode, theme, is_public, is_featured,
      published_slug, published_version_id, current_version_id, remixed_from_id,
      view_count, remix_count, seo_title, seo_description, author_name, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, 0, NULL, NULL, ?, ?, 1, 0, ?, ?, 'Builder', ?, ?)`,
    args: [
      newId,
      newTitle,
      source.description,
      source.category,
      source.mode,
      source.theme,
      newVersionId,
      source.id,
      newTitle,
      source.seoDescription,
      now,
      now,
    ],
  });

  await db.execute({
    sql: "UPDATE projects SET remix_count = remix_count + 1 WHERE id = ?",
    args: [sourceProjectId],
  });

  await appendChatMessage({
    projectId: newId,
    role: "agent",
    agentId: "mike",
    content: isZh
      ? `已将 **${source.title}** 复刻到你的专属工作台！全部源码已载入 **Version 1**。直接在下方告诉团队你想定制的新功能，或点击预览下方的 **点选元素** 对任意组件做可视化微调。`
      : `Remixed **${source.title}** into your workspace! All source files are loaded in **Version 1**. Tell the team what you'd like to customize, or use **Select element** below the preview to visually edit any component.`,
    versionId: newVersionId ?? undefined,
    versionNumber: newVersionId ? 1 : undefined,
  });

  return getProjectDetail(newId);
}

export async function appendChatMessage(
  msg: Omit<ChatMessage, "id" | "createdAt"> & { id?: string }
): Promise<ChatMessage> {
  const db = await ensureDbInitialized();
  const id = msg.id || `msg-${nanoid(9)}`;
  const now = new Date().toISOString();

  const seqRes = await db.execute({
    sql: "SELECT COALESCE(MAX(seq), 0) + 1 AS next_seq FROM chat_messages WHERE project_id = ?",
    args: [msg.projectId],
  });
  const nextSeq = Number(seqRes.rows[0]?.next_seq ?? 1);

  await db.execute({
    sql: `INSERT INTO chat_messages (
      id, project_id, role, agent_id, content, steps_json, artifact_json,
      visual_pins_json, version_id, version_number, created_at, seq
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      id,
      msg.projectId,
      msg.role,
      msg.agentId ?? null,
      msg.content,
      msg.steps ? JSON.stringify(msg.steps) : null,
      msg.artifact ? JSON.stringify(msg.artifact) : null,
      msg.visualPins ? JSON.stringify(msg.visualPins) : null,
      msg.versionId ?? null,
      msg.versionNumber ?? null,
      now,
      nextSeq,
    ],
  });

  await db.execute({
    sql: "UPDATE projects SET updated_at = ? WHERE id = ?",
    args: [now, msg.projectId],
  });

  return {
    ...msg,
    id,
    createdAt: now,
  };
}

export async function createProjectVersion(input: {
  projectId: string;
  title: string;
  summary: string;
  files: Record<string, string>;
  entryFile?: string;
}): Promise<ProjectVersion> {
  const db = await ensureDbInitialized();
  const maxRes = await db.execute({
    sql: "SELECT COALESCE(MAX(version_number), 0) + 1 AS next_ver FROM project_versions WHERE project_id = ?",
    args: [input.projectId],
  });
  const versionNumber = Number(maxRes.rows[0]?.next_ver ?? 1);
  const id = `ver-${nanoid(9)}`;
  const now = new Date().toISOString();
  const entryFile = input.entryFile || "src/App.tsx";

  await db.execute({
    sql: `INSERT INTO project_versions (
      id, project_id, version_number, title, summary, files_json, entry_file, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      id,
      input.projectId,
      versionNumber,
      input.title,
      input.summary,
      JSON.stringify(input.files),
      entryFile,
      now,
    ],
  });

  await db.execute({
    sql: "UPDATE projects SET current_version_id = ?, updated_at = ? WHERE id = ?",
    args: [id, now, input.projectId],
  });

  return {
    id,
    projectId: input.projectId,
    versionNumber,
    title: input.title,
    summary: input.summary,
    files: input.files,
    entryFile,
    createdAt: now,
  };
}

export async function updateVersionFilesInPlace(
  versionId: string,
  projectId: string,
  files: Record<string, string>
): Promise<void> {
  const db = await ensureDbInitialized();
  const now = new Date().toISOString();
  await db.execute({
    sql: "UPDATE project_versions SET files_json = ? WHERE id = ? AND project_id = ?",
    args: [JSON.stringify(files), versionId, projectId],
  });
  await db.execute({
    sql: "UPDATE projects SET updated_at = ? WHERE id = ?",
    args: [now, projectId],
  });
}

export async function revertToVersion(
  projectId: string,
  versionId: string,
  locale: "zh" | "en" = "zh"
): Promise<ProjectDetail | null> {
  const db = await ensureDbInitialized();
  const verRes = await db.execute({
    sql: "SELECT * FROM project_versions WHERE id = ? AND project_id = ?",
    args: [versionId, projectId],
  });
  if (verRes.rows.length === 0) return null;
  const target = rowToVersion(verRes.rows[0] as Record<string, unknown>);
  const now = new Date().toISOString();

  await db.execute({
    sql: "UPDATE projects SET current_version_id = ?, updated_at = ? WHERE id = ?",
    args: [versionId, now, projectId],
  });

  await appendChatMessage({
    projectId,
    role: "agent",
    agentId: "mike",
    content:
      locale === "zh"
        ? `已将工作台回滚至 **Version ${target.versionNumber}**（${target.title}）。`
        : `Reverted workspace active state back to **Version ${target.versionNumber}** (${target.title}).`,
    versionId: target.id,
    versionNumber: target.versionNumber,
  });

  return getProjectDetail(projectId);
}

export async function updateProjectMeta(
  projectId: string,
  patch: Partial<
    Pick<
      Project,
      "title" | "description" | "category" | "mode" | "theme" | "isPublic" | "seoTitle" | "seoDescription"
    >
  >
): Promise<Project | null> {
  const db = await ensureDbInitialized();
  const sets: string[] = [];
  const args: Array<string | number | null> = [];

  if (patch.title !== undefined) {
    sets.push("title = ?");
    args.push(patch.title);
  }
  if (patch.description !== undefined) {
    sets.push("description = ?");
    args.push(patch.description);
  }
  if (patch.category !== undefined) {
    sets.push("category = ?");
    args.push(patch.category);
  }
  if (patch.mode !== undefined) {
    sets.push("mode = ?");
    args.push(patch.mode);
  }
  if (patch.theme !== undefined) {
    sets.push("theme = ?");
    args.push(patch.theme);
  }
  if (patch.isPublic !== undefined) {
    sets.push("is_public = ?");
    args.push(patch.isPublic ? 1 : 0);
  }
  if (patch.seoTitle !== undefined) {
    sets.push("seo_title = ?");
    args.push(patch.seoTitle);
  }
  if (patch.seoDescription !== undefined) {
    sets.push("seo_description = ?");
    args.push(patch.seoDescription);
  }

  if (sets.length > 0) {
    sets.push("updated_at = ?");
    args.push(new Date().toISOString());
    args.push(projectId);
    await db.execute({
      sql: `UPDATE projects SET ${sets.join(", ")} WHERE id = ?`,
      args,
    });
  }

  const res = await db.execute({ sql: "SELECT * FROM projects WHERE id = ?", args: [projectId] });
  if (res.rows.length === 0) return null;
  return rowToProject(res.rows[0] as Record<string, unknown>);
}

export async function publishProject(
  projectId: string
): Promise<{ slug: string; project: Project } | null> {
  const db = await ensureDbInitialized();
  const detail = await getProjectDetail(projectId);
  if (!detail || !detail.currentVersion) return null;

  const baseSlug = detail.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 28);
  const slug = detail.publishedSlug || `${baseSlug || "app"}-${nanoid(5).toLowerCase()}`;
  const now = new Date().toISOString();

  await db.execute({
    sql: `UPDATE projects
          SET published_slug = ?, published_version_id = ?, is_public = 1, updated_at = ?
          WHERE id = ?`,
    args: [slug, detail.currentVersion.id, now, projectId],
  });

  const updated = await db.execute({
    sql: "SELECT * FROM projects WHERE id = ?",
    args: [projectId],
  });
  return {
    slug,
    project: rowToProject(updated.rows[0] as Record<string, unknown>),
  };
}

export async function updateMessageArtifact(
  messageId: string,
  artifact: ChatMessage["artifact"]
): Promise<void> {
  const db = await ensureDbInitialized();
  await db.execute({
    sql: "UPDATE chat_messages SET artifact_json = ? WHERE id = ?",
    args: [artifact ? JSON.stringify(artifact) : null, messageId],
  });
}

export async function deleteProject(projectId: string): Promise<boolean> {
  const db = await ensureDbInitialized();
  const check = await db.execute({
    sql: "SELECT id, is_featured FROM projects WHERE id = ?",
    args: [projectId],
  });
  if (check.rows.length === 0) return false;
  // Protect built-in featured showcase projects from accidental public deletion
  if (Number(check.rows[0].is_featured) === 1) {
    return false;
  }

  await db.execute({
    sql: "DELETE FROM chat_messages WHERE project_id = ?",
    args: [projectId],
  });
  await db.execute({
    sql: "DELETE FROM project_versions WHERE project_id = ?",
    args: [projectId],
  });
  await db.execute({
    sql: "DELETE FROM projects WHERE id = ?",
    args: [projectId],
  });
  return true;
}

export async function getPublishedAppBySlug(slug: string): Promise<{
  project: Project;
  version: ProjectVersion;
} | null> {
  const db = await ensureDbInitialized();
  const projRes = await db.execute({
    sql: "SELECT * FROM projects WHERE published_slug = ?",
    args: [slug],
  });
  if (projRes.rows.length === 0) return null;
  const project = rowToProject(projRes.rows[0] as Record<string, unknown>);
  const verId = project.publishedVersionId || project.currentVersionId;
  if (!verId) return null;

  const verRes = await db.execute({
    sql: "SELECT * FROM project_versions WHERE id = ?",
    args: [verId],
  });
  if (verRes.rows.length === 0) return null;

  await db.execute({
    sql: "UPDATE projects SET view_count = view_count + 1 WHERE id = ?",
    args: [project.id],
  });

  return {
    project: { ...project, viewCount: project.viewCount + 1 },
    version: rowToVersion(verRes.rows[0] as Record<string, unknown>),
  };
}

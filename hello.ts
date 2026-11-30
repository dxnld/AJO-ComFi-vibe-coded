import { attachDatabasePool } from "@neon/functions";
import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
});
attachDatabasePool(pool);

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204 });
    }

    try {
      const { rows } = await pool.query<{ now: string; db: string }>(
        "SELECT now()::text AS now, current_database() AS db",
      );
      return Response.json({
        ok: true,
        service: "ajo-comfi-function",
        path: url.pathname,
        branch: process.env.NEON_BRANCH || "production",
        branchId: process.env.NEON_BRANCH_ID || null,
        dbConnected: true,
        db: rows[0]?.db || "neondb",
        dbTime: rows[0]?.now || null,
      });
    } catch (err: any) {
      return Response.json(
        {
          ok: false,
          service: "ajo-comfi-function",
          error: err?.message || "Database probe failed",
        },
        { status: 500 },
      );
    }
  },
};

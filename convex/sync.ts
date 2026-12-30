import { mutation } from "./_generated/server";
import { v } from "convex/values";

// รับคำสั่งจากเครื่องหน้างาน (รวมที่ค้างไว้ตอนออฟไลน์) โดยอ้างรายการด้วย potId ที่เครื่องสร้างเอง
const OP_KEEP_MS = 30 * 24 * 60 * 60 * 1000;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const apply = mutation({
  args: {
    opId: v.string(),
    type: v.union(
      v.literal("create"),
      v.literal("baskets"),
      v.literal("duration"),
      v.literal("start"),
      v.literal("table"),
      v.literal("remove"),
      v.literal("complete"),
      v.literal("autoClose"),
    ),
    potId: v.string(),
    at: v.number(), // เวลาที่พนักงานกดจริง
    table: v.optional(v.string()),
    duration: v.optional(v.number()),
    delta: v.optional(v.number()),
    baskets: v.optional(v.number()),
    isFix: v.optional(v.boolean()),
    isTakeaway: v.optional(v.boolean()),
  },
  handler: async (ctx, op) => {
    const done = await ctx.db.query("ops").withIndex("by_opId", (q) => q.eq("opId", op.opId)).first();
    if (done) return true;
    await ctx.db.insert("ops", { opId: op.opId });
    const old = await ctx.db
      .query("ops")
      .withIndex("by_creation_time", (q) => q.lt("_creationTime", Date.now() - OP_KEEP_MS))
      .take(5);
    for (const row of old) await ctx.db.delete(row._id);

    const at = Math.min(op.at, Date.now());
    const pot = await ctx.db.query("pots").withIndex("by_potId", (q) => q.eq("potId", op.potId)).first();

    if (op.type === "create") {
      const table = (op.table ?? "").trim();
      if (pot || !table) return false;
      await ctx.db.insert("pots", {
        potId: op.potId,
        status: "reserved",
        table,
        baskets: clamp(Math.trunc(op.baskets ?? 1), 1, 50),
        duration: clamp(op.duration ?? 600, 60, 1800),
        reservedAt: at,
        isFix: !!op.isFix,
        isTakeaway: !!op.isTakeaway,
        wasMoved: false,
      });
      return true;
    }

    if (!pot) return false; // เครื่องอื่นปิดรายการไปแล้ว

    if (op.type === "baskets" || op.type === "duration") {
      if (pot.status !== "reserved") return false;
      const delta = Math.trunc(op.delta ?? 0);
      await ctx.db.patch(
        pot._id,
        op.type === "baskets"
          ? { baskets: clamp(pot.baskets + delta, 1, 50) }
          : { duration: clamp(pot.duration + delta, 60, 1800) },
      );
    } else if (op.type === "start") {
      if (pot.status !== "reserved") return false;
      await ctx.db.patch(pot._id, { status: "active", startedAt: at });
    } else if (op.type === "table") {
      const table = (op.table ?? "").trim();
      if (!table) return false;
      if (table !== pot.table) await ctx.db.patch(pot._id, { table, wasMoved: true });
    } else if (op.type === "remove") {
      await ctx.db.delete(pot._id);
    } else {
      if (pot.status !== "active" || !pot.startedAt) return false;
      const cookSeconds = Math.max(0, Math.floor((at - pot.startedAt) / 1000));
      const autoClose = op.type === "autoClose";
      if (autoClose && cookSeconds - pot.duration < 40 * 60) return false;
      await ctx.db.insert("history", {
        potId: pot.potId,
        table: pot.table,
        baskets: pot.baskets,
        isFix: !!pot.isFix,
        isTakeaway: !!pot.isTakeaway,
        wasMoved: !!pot.wasMoved,
        wasOverdue: autoClose || cookSeconds - pot.duration > 60,
        autoClose,
        startedAt: pot.startedAt,
        servedAt: at,
        cookSeconds,
      });
      await ctx.db.delete(pot._id);
    }
    return true;
  },
});

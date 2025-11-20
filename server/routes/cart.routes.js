// server/routes/cart.routes.js
import { Router } from "express";
import mongoose from "mongoose";
import MenuItem from "../models/MenuItem.js";

const { Types } = mongoose;
const router = Router();

router.post("/price", async (req, res) => {
  try {
    const { items } = req.body || {};
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: "No items provided" });
    }

    // Accept several possible keys from the client
    const norm = items.map((i) => {
      const rawId = i.menuItemId ?? i.menuId ?? i._id ?? i.id ?? "";
      const menuItemId = String(rawId).trim();
      const qty = Math.max(1, Number(i.qty || 1));
      return { menuItemId, qty };
    });

    // Validate ObjectIds up front
    const invalidFormat = norm
      .filter(x => !x.menuItemId || !Types.ObjectId.isValid(x.menuItemId))
      .map(x => x.menuItemId || "(empty)");

    if (invalidFormat.length) {
      return res.status(400).json({
        message: "One or more menu item ids are not valid ObjectIds",
        invalidIds: invalidFormat
      });
    }

    // Fetch all unique ids
    const ids = [...new Set(norm.map(i => i.menuItemId))];
    const dbItems = await MenuItem.find({ _id: { $in: ids } }).lean();
    const dbMap = new Map(dbItems.map(d => [String(d._id), d]));

    // Report all missing ids at once (clearer than failing on first)
    const missing = ids.filter(id => !dbMap.has(id));
    if (missing.length) {
      return res.status(400).json({
        message: "Invalid menu item(s)",
        missingIds: missing
      });
    }

    // Build priced list
    const priced = norm.map(i => {
      const m = dbMap.get(i.menuItemId);
      return {
        menuItemId: i.menuItemId,
        name: m.name,
        price: m.price,
        qty: i.qty,
        subtotal: m.price * i.qty,
        restaurant: String(m.restaurant),
      };
    });

    // Enforce single-restaurant order
    const restaurants = new Set(priced.map(p => p.restaurant));
    if (restaurants.size > 1) {
      return res.status(400).json({ message: "Items must be from one restaurant" });
    }

    const total = priced.reduce((s, x) => s + x.subtotal, 0);
    res.json({ items: priced, total, restaurant: [...restaurants][0] });
  } catch (e) {
    console.error("Cart pricing error:", e);
    res.status(500).json({ message: "Server error while pricing cart" });
  }
});

export default router;

const pool = require("../../../lib/db");
const {
    allowMethods,
    bodyTooLarge,
    getBody,
    rateLimit,
    sendServerError
} = require("../../../lib/security");

const TOKEN = /^[A-Za-z0-9-]{36}$/;

module.exports = async (req, res) => {
    res.setHeader("Cache-Control", "no-store");

    if (!allowMethods(req, res, ["POST"])) return;
    if (bodyTooLarge(req, res)) return;
    if (!(await rateLimit(req, res, "reply", 60, 600))) return;

    const token = getBody(req).token;

    if (typeof token !== "string" || !TOKEN.test(token)) {
        return res.status(404).end();
    }

    try {
        const [rows] = await pool.execute(
            `SELECT comment, reply, reply_seen
             FROM feedback
             WHERE reply_token = ?
             LIMIT 1`,
            [token]
        );

        if (rows.length === 0) {
            return res.status(404).end();
        }

        const row = rows[0];
        const hasReply = typeof row.reply === "string" && row.reply.trim() !== "";

        if (!hasReply || Number(row.reply_seen) === 1) {
            return res.status(204).end();
        }

        return res.status(200).json({
            comment: row.comment,
            reply: row.reply
        });
    } catch (error) {
        return sendServerError(res, error);
    }
};
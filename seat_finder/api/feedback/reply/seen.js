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
    if (!(await rateLimit(req, res, "replyseen", 60, 600))) return;

    const token = getBody(req).token;

    if (typeof token !== "string" || !TOKEN.test(token)) {
        return res.status(204).end();
    }

    try {
        await pool.execute(
            "UPDATE feedback SET reply_seen = 1 WHERE reply_token = ?",
            [token]
        );

        return res.status(204).end();
    } catch (error) {
        return sendServerError(res, error);
    }
};
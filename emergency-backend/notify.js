async function notifyReport(client, reportId, title, body) {
  await client.query(
    `INSERT INTO notifications (user_id, report_id, title_ar, body_ar)
     SELECT DISTINCT u.id, $1::uuid, $2::text, $3::text
       FROM users u
      WHERE u.deleted_at IS NULL
        AND u.notify_status_updates = TRUE
        AND (
          u.id IN (SELECT user_id FROM reports
                    WHERE id = $1::uuid OR master_report_id = $1::uuid)
          OR u.id IN (SELECT user_id FROM report_followers
                       WHERE report_id = $1::uuid
                          OR report_id IN (SELECT id FROM reports
                                            WHERE master_report_id = $1::uuid))
        )`,
    [reportId, title, body]
  );
}

module.exports = { notifyReport };
export async function deleteTechnicalLesson(db, id) {
  if (!db) {
    return {
      deleted: false,
      storageAvailable: false,
      message: "D1 is not configured. No technical lesson was deleted.",
    };
  }

  const result = await db
    .prepare("DELETE FROM technical_lessons WHERE id = ?")
    .bind(id)
    .run();

  return {
    deleted: Number(result.meta?.changes ?? 0) > 0,
    storageAvailable: true,
    id,
  };
}

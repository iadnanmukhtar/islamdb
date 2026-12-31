export async function actionResult(response: Response) {
  try {
    return await response.json();
  } catch {
    // A gateway may return HTML or interrupt a write that still commits.
    throw Error("Could not confirm the save. Check the record before trying again.");
  }
}

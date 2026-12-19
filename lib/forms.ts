export type ActionState = { ok?: string; error?: string } | null

export type ServerAction = (
  state: ActionState,
  formData: FormData,
) => Promise<ActionState>

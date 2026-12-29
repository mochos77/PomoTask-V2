export function formatFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Se cerró la ventana de inicio de sesión. Permití ventanas emergentes e intentá nuevamente.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'El acceso con correo y contraseña aún no está habilitado en Firebase Authentication. Habilitalo en Firebase Console > Authentication > Sign-in method, o ingresá con Google.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Correo electrónico o contraseña incorrectos.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'Ese correo ya está registrado. Probá iniciando sesión.';
  }
  if (code === 'auth/weak-password') {
    return 'Elegí una contraseña de al menos 6 caracteres.';
  }
  return err instanceof Error ? err.message : 'No se pudo completar el inicio de sesión.';
}

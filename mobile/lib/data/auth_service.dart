import 'package:supabase_flutter/supabase_flutter.dart';

/// Minimal session model, decoupled from the auth SDK so tests can fake it.
class AppSession {
  const AppSession({required this.userId, required this.email});

  final String userId;
  final String email;
}

/// Authentication abstraction injected into [AuthController]; fakeable in
/// tests. Implementations throw [AuthException] on failure.
abstract class AuthService {
  /// Synchronous snapshot of the current session (`null` = signed out).
  AppSession? get currentSession;

  /// Emits the current session, then every change.
  Stream<AppSession?> sessions();

  /// Throws [AuthException] on invalid credentials or network failure.
  Future<void> signIn(String email, String password);

  Future<void> signOut();
}

class SupabaseAuthService implements AuthService {
  SupabaseAuthService(this._client);

  final SupabaseClient _client;

  AppSession? _toSession(Session? session) {
    final user = session?.user;
    if (user == null) return null;
    return AppSession(userId: user.id, email: user.email ?? '');
  }

  @override
  AppSession? get currentSession => _toSession(_client.auth.currentSession);

  @override
  Stream<AppSession?> sessions() => _client.auth.onAuthStateChange
      .map((state) => _toSession(state.session));

  @override
  Future<void> signIn(String email, String password) async {
    await _client.auth.signInWithPassword(email: email, password: password);
  }

  @override
  Future<void> signOut() => _client.auth.signOut();
}
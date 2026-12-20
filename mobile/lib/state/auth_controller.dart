import 'dart:async';

import 'package:flutter/foundation.dart';

import '../data/auth_service.dart';

enum AuthStatus { loading, signedOut, signedIn }

class AuthController extends ChangeNotifier {
  AuthController(this._service) {
    _session = _service.currentSession;
    _status = _session != null ? AuthStatus.signedIn : AuthStatus.loading;
    _subscription = _service.sessions().listen(_onSession);
  }

  final AuthService _service;
  StreamSubscription<AppSession?>? _subscription;
  AppSession? _session;
  AuthStatus _status = AuthStatus.loading;

  AuthStatus get status => _status;

  AppSession? get session => _session;

  void _onSession(AppSession? session) {
    _session = session;
    _status = session != null ? AuthStatus.signedIn : AuthStatus.signedOut;
    notifyListeners();
  }

  Future<void> signIn(String email, String password) =>
      _service.signIn(email, password);

  Future<void> signOut() => _service.signOut();

  @override
  void dispose() {
    _subscription?.cancel();
    super.dispose();
  }
}
import 'dart:async';

import 'package:crm_ecoles_mobile/data/auth_service.dart';
import 'package:crm_ecoles_mobile/data/school_repository.dart';

class FakeAuthService implements AuthService {
  FakeAuthService({this._session});

  AppSession? _session;
  final _controller = StreamController<AppSession?>.broadcast();

  String? signInEmail;
  String? signInPassword;
  Object? signInError;
  int signOutCalls = 0;

  @override
  AppSession? get currentSession => _session;

  @override
  Stream<AppSession?> sessions() => _controller.stream;

  @override
  Future<void> signIn(String email, String password) async {
    signInEmail = email;
    signInPassword = password;
    if (signInError != null) throw signInError!;
    _session = AppSession(userId: 'user-1', email: email);
    _controller.add(_session);
  }

  @override
  Future<void> signOut() async {
    signOutCalls += 1;
    _session = null;
    _controller.add(null);
  }

  void emit(AppSession? session) {
    _session = session;
    _controller.add(session);
  }

  void dispose() => _controller.close();
}

class FakeSchoolRepository implements SchoolRepository {
  FakeSchoolRepository(this._schools);

  List<SchoolSummary> _schools;
  Object? error;

  @override
  Future<List<SchoolSummary>> listMySchools(String userId) async {
    if (error != null) throw error!;
    return _schools;
  }

  set schools(List<SchoolSummary> values) => _schools = values;
}

SchoolSummary buildSchool({
  String id = 'school-1',
  String name = 'Groupe Scolaire Test',
  List<String> roles = const ['direction'],
  String? primaryColor,
  String? logoUrl,
}) {
  return SchoolSummary(
    id: id,
    name: name,
    roles: roles,
    primaryColor: primaryColor,
    logoUrl: logoUrl,
  );
}
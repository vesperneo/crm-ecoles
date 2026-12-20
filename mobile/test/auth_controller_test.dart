import 'package:crm_ecoles_mobile/data/auth_service.dart';
import 'package:crm_ecoles_mobile/state/auth_controller.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fakes.dart';

void main() {
  test('starts loading without a session, then follows the stream', () async {
    final service = FakeAuthService();
    addTearDown(service.dispose);
    final controller = AuthController(service);
    addTearDown(controller.dispose);

    expect(controller.status, AuthStatus.loading);
    expect(controller.session, isNull);

    service.emit(const AppSession(userId: 'u1', email: 'a@b.ma'));
    await pumpEventQueue();
    expect(controller.status, AuthStatus.signedIn);
    expect(controller.session?.userId, 'u1');

    service.emit(null);
    await pumpEventQueue();
    expect(controller.status, AuthStatus.signedOut);
  });

  test('starts signedIn when a session already exists', () {
    final service = FakeAuthService(
      session: const AppSession(userId: 'u1', email: 'a@b.ma'),
    );
    addTearDown(service.dispose);
    final controller = AuthController(service);
    addTearDown(controller.dispose);

    expect(controller.status, AuthStatus.signedIn);
    expect(controller.session?.email, 'a@b.ma');
  });

  test('signIn delegates to the service', () async {
    final service = FakeAuthService();
    addTearDown(service.dispose);
    final controller = AuthController(service);
    addTearDown(controller.dispose);

    await controller.signIn(' parent@ecole.ma ', 'secret');
    await controller.signIn('parent@ecole.ma', 'secret');

    expect(service.signInEmail, 'parent@ecole.ma');
    expect(service.signInPassword, 'secret');
    expect(controller.status, AuthStatus.signedIn);
  });

  test('signOut delegates to the service', () async {
    final service = FakeAuthService(
      session: const AppSession(userId: 'u1', email: 'a@b.ma'),
    );
    addTearDown(service.dispose);
    final controller = AuthController(service);
    addTearDown(controller.dispose);

    await controller.signOut();

    expect(service.signOutCalls, 1);
    expect(controller.status, AuthStatus.signedOut);
  });
}
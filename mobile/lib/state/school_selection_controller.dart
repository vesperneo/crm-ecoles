import 'package:flutter/foundation.dart';

import '../data/school_repository.dart';

/// Holds the school currently selected on the device (white-label theming
/// and role-based spaces depend on it).
class SchoolSelectionController extends ChangeNotifier {
  SchoolSummary? _selected;

  SchoolSummary? get selected => _selected;

  void select(SchoolSummary school) {
    if (_selected?.id == school.id) return;
    _selected = school;
    notifyListeners();
  }

  void clear() {
    if (_selected == null) return;
    _selected = null;
    notifyListeners();
  }
}
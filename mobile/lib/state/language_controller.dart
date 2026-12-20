import 'package:flutter/foundation.dart';

import '../l10n/strings.dart';

class LanguageController extends ChangeNotifier {
  LanguageController([AppLanguage language = AppLanguage.fr])
      : _language = language;

  AppLanguage _language;

  AppLanguage get language => _language;

  Strings get strings => Strings(_language);

  void toggle() {
    _language =
        _language == AppLanguage.fr ? AppLanguage.ar : AppLanguage.fr;
    notifyListeners();
  }

  void setLanguage(AppLanguage language) {
    if (_language == language) return;
    _language = language;
    notifyListeners();
  }
}
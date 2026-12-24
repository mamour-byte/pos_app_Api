# Documentation Frontend — Gestion des Tokens & Refresh Automatique

## Diagnostic du problème

Le backend émet :
- `access_token` : valide **1 heure** (JWT signé HS512)
- `refresh_token` : valide **90 jours** (rotation à chaque usage)

L'OTP n'est requis qu'à l'inscription ou sur un **nouvel appareil** (`POST /auth/phone/login/new-device`).  
La connexion quotidienne par PIN (`POST /auth/phone/login/pin`) ne nécessite **jamais d'OTP**.

Si l'app demande un OTP trop souvent, c'est que :
1. Le `refresh_token` n'est **pas persisté** entre les sessions
2. L'intercepteur HTTP **ne rafraîchit pas** le `access_token` automatiquement
3. Le nouveau `refresh_token` retourné après rotation **n'est pas sauvegardé**

---

## Architecture de la solution

```
┌─────────────────────────────────────────────────┐
│  Secure Storage (flutter_secure_storage)         │
│  • access_token                                  │
│  • refresh_token   ← jamais perdre celui-ci      │
│  • device_id       ← stable, généré une seule fois│
└─────────────────────────────────────────────────┘
           │
           ▼
┌─────────────────────────────────────────────────┐
│  AuthInterceptor (Dio)                           │
│  1. Ajoute Bearer sur chaque requête             │
│  2. Sur 401 → appelle POST /auth/refresh         │
│  3. Sauvegarde les nouveaux tokens               │
│  4. Rejoue la requête originale                  │
└─────────────────────────────────────────────────┘
           │
           ▼
┌─────────────────────────────────────────────────┐
│  AuthService (Flutter)                           │
│  • login()     → sauvegarde access + refresh     │
│  • refresh()   → rotation + sauvegarde           │
│  • logout()    → efface tout                     │
│  • isLoggedIn → vérifie refresh_token présent    │
└─────────────────────────────────────────────────┘
```

---

## Implémentation complète

### 1. Dépendances

```yaml
# pubspec.yaml
dependencies:
  dio: ^5.4.0
  flutter_secure_storage: ^9.0.0
  jwt_decoder: ^2.0.1
```

---

### 2. TokenStorage — persistance sécurisée

```dart
// lib/core/auth/token_storage.dart
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:uuid/uuid.dart';

class TokenStorage {
  static const _storage = FlutterSecureStorage(
    aOptions: AndroidOptions(encryptedSharedPreferences: true),
    iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock),
  );

  static const _keyAccess  = 'access_token';
  static const _keyRefresh = 'refresh_token';
  static const _keyDevice  = 'device_id';

  // ── Tokens ──────────────────────────────────────────────

  static Future<void> saveTokens({
    required String accessToken,
    required String refreshToken,
  }) async {
    await Future.wait([
      _storage.write(key: _keyAccess,  value: accessToken),
      _storage.write(key: _keyRefresh, value: refreshToken),
    ]);
  }

  static Future<String?> getAccessToken()  => _storage.read(key: _keyAccess);
  static Future<String?> getRefreshToken() => _storage.read(key: _keyRefresh);

  static Future<void> clearTokens() async {
    await Future.wait([
      _storage.delete(key: _keyAccess),
      _storage.delete(key: _keyRefresh),
    ]);
  }

  // ── Device ID — généré une seule fois, jamais effacé ────

  static Future<String> getOrCreateDeviceId() async {
    final existing = await _storage.read(key: _keyDevice);
    if (existing != null) return existing;
    final id = const Uuid().v4();
    await _storage.write(key: _keyDevice, value: id);
    return id;
  }
}
```

---

### 3. AuthService Flutter

```dart
// lib/core/auth/auth_service.dart
import 'package:dio/dio.dart';
import 'package:jwt_decoder/jwt_decoder.dart';
import 'token_storage.dart';

class AuthService {
  final Dio _dio;

  AuthService(this._dio);

  // Connexion par PIN (usage quotidien — pas d'OTP)
  Future<void> loginWithPin(String phoneNumber, String pin) async {
    final deviceId = await TokenStorage.getOrCreateDeviceId();

    final response = await _dio.post('/auth/phone/login/pin', data: {
      'phoneNumber': phoneNumber,
      'pin': pin,
      'deviceId': deviceId,
    });

    await TokenStorage.saveTokens(
      accessToken:  response.data['access_token'],
      refreshToken: response.data['refresh_token'],
    );
  }

  // Refresh — appelé automatiquement par l'intercepteur
  Future<bool> refresh() async {
    final refreshToken = await TokenStorage.getRefreshToken();
    if (refreshToken == null) return false;

    final deviceId = await TokenStorage.getOrCreateDeviceId();

    try {
      // Utiliser un Dio sans intercepteur pour éviter la boucle infinie
      final plainDio = Dio(BaseOptions(baseUrl: _dio.options.baseUrl));
      final response = await plainDio.post('/auth/refresh', data: {
        'refreshToken': refreshToken,
        'deviceId': deviceId,
      });

      // CRITIQUE : sauvegarder le NOUVEAU refresh_token (rotation)
      await TokenStorage.saveTokens(
        accessToken:  response.data['access_token'],
        refreshToken: response.data['refresh_token'],
      );

      return true;
    } catch (_) {
      return false;
    }
  }

  // Vérifie si l'utilisateur est connecté (refresh_token présent et non expiré)
  Future<bool> isLoggedIn() async {
    final token = await TokenStorage.getRefreshToken();
    if (token == null) return false;
    try {
      return !JwtDecoder.isExpired(token);
    } catch (_) {
      return false;
    }
  }

  Future<void> logout() async {
    final refreshToken = await TokenStorage.getRefreshToken();
    if (refreshToken != null) {
      try {
        await _dio.post('/auth/logout', data: {'refreshToken': refreshToken});
      } catch (_) {}
    }
    await TokenStorage.clearTokens();
  }
}
```

---

### 4. AuthInterceptor — refresh automatique sur 401

```dart
// lib/core/auth/auth_interceptor.dart
import 'package:dio/dio.dart';
import 'token_storage.dart';
import 'auth_service.dart';

class AuthInterceptor extends Interceptor {
  final Dio dio;
  final AuthService authService;

  // Mutex simple pour éviter plusieurs refresh simultanés
  bool _isRefreshing = false;
  final List<_PendingRequest> _pendingQueue = [];

  AuthInterceptor({required this.dio, required this.authService});

  @override
  Future<void> onRequest(
    RequestOptions options,
    RequestInterceptorHandler handler,
  ) async {
    final token = await TokenStorage.getAccessToken();
    if (token != null) {
      options.headers['Authorization'] = 'Bearer $token';
    }
    handler.next(options);
  }

  @override
  Future<void> onError(
    DioException err,
    ErrorInterceptorHandler handler,
  ) async {
    // Ignorer les erreurs qui ne sont pas des 401
    if (err.response?.statusCode != 401) {
      handler.next(err);
      return;
    }

    // Éviter de boucler sur la route /auth/refresh elle-même
    if (err.requestOptions.path.contains('/auth/refresh')) {
      handler.next(err);
      return;
    }

    final options = err.requestOptions;

    // Si un refresh est déjà en cours, mettre en attente
    if (_isRefreshing) {
      final completer = _PendingRequest(options, handler);
      _pendingQueue.add(completer);
      return;
    }

    _isRefreshing = true;

    final success = await authService.refresh();

    _isRefreshing = false;

    if (!success) {
      // Refresh échoué → logout complet, rediriger vers login
      await authService.logout();
      // Rejeter toutes les requêtes en attente
      for (final pending in _pendingQueue) {
        pending.handler.next(err);
      }
      _pendingQueue.clear();
      handler.next(err);
      return;
    }

    // Refresh réussi → rejouer la requête originale avec le nouveau token
    final newToken = await TokenStorage.getAccessToken();
    options.headers['Authorization'] = 'Bearer $newToken';

    try {
      final response = await dio.fetch(options);
      handler.resolve(response);

      // Rejouer les requêtes en attente
      for (final pending in _pendingQueue) {
        final pendingOpts = pending.options;
        pendingOpts.headers['Authorization'] = 'Bearer $newToken';
        try {
          final r = await dio.fetch(pendingOpts);
          pending.handler.resolve(r);
        } catch (e) {
          pending.handler.next(e as DioException);
        }
      }
    } catch (e) {
      handler.next(e as DioException);
    } finally {
      _pendingQueue.clear();
    }
  }
}

class _PendingRequest {
  final RequestOptions options;
  final ErrorInterceptorHandler handler;
  _PendingRequest(this.options, this.handler);
}
```

---

### 5. Configuration du client Dio

```dart
// lib/core/network/dio_client.dart
import 'package:dio/dio.dart';
import '../auth/auth_interceptor.dart';
import '../auth/auth_service.dart';

Dio createDio(String baseUrl) {
  final dio = Dio(BaseOptions(
    baseUrl: baseUrl,
    connectTimeout: const Duration(seconds: 15),
    receiveTimeout: const Duration(seconds: 15),
    headers: {'Content-Type': 'application/json'},
  ));

  final authService = AuthService(dio);

  dio.interceptors.add(
    AuthInterceptor(dio: dio, authService: authService),
  );

  return dio;
}
```

---

### 6. Initialisation au démarrage de l'app

```dart
// lib/main.dart ou lib/app.dart
Future<Widget> _resolveInitialRoute() async {
  final authService = getIt<AuthService>();
  final loggedIn = await authService.isLoggedIn();

  if (loggedIn) {
    // Refresh proactif si le access_token est proche de l'expiration
    final accessToken = await TokenStorage.getAccessToken();
    if (accessToken != null) {
      final exp = JwtDecoder.getExpirationDate(accessToken);
      final remaining = exp.difference(DateTime.now());
      // Rafraîchir si moins de 5 minutes restantes
      if (remaining.inMinutes < 5) {
        await authService.refresh();
      }
    }
    return const HomeScreen();
  }

  return const LoginScreen();
}
```

---

## Règles critiques à respecter

### Sauvegarder le refresh_token après CHAQUE rotation

Le backend utilise la **rotation de refresh token** : à chaque appel à `POST /auth/refresh`, l'ancien refresh token est révoqué et un nouveau est émis. Si le nouveau n'est pas sauvegardé, le prochain refresh échouera et forcera une re-auth.

```dart
// TOUJOURS sauvegarder les DEUX tokens après un refresh
await TokenStorage.saveTokens(
  accessToken:  response.data['access_token'],   // ← nouveau
  refreshToken: response.data['refresh_token'],  // ← nouveau (rotation)
);
```

### Ne jamais effacer le device_id

Le `device_id` identifie l'appareil. Il doit survivre aux logouts et même aux réinstallations si possible. Cela permet au backend de révoquer uniquement les tokens d'un appareil spécifique.

```dart
// logout() → effacer SEULEMENT les tokens, pas le device_id
await Future.wait([
  _storage.delete(key: 'access_token'),
  _storage.delete(key: 'refresh_token'),
  // NE PAS effacer 'device_id'
]);
```

### OTP requis uniquement sur nouvel appareil

| Situation | Route | OTP requis |
|---|---|:---:|
| Connexion quotidienne | `POST /auth/phone/login/pin` | ❌ |
| Premier login sur nouvel appareil | `POST /auth/phone/login/new-device` | ✅ |
| Inscription | `POST /auth/phone/register` | ✅ |
| Réinitialisation PIN | `POST /auth/phone/pin/reset` | ✅ |

> Si l'app redemande un OTP lors d'une connexion normale, c'est que le refresh token a été perdu ou révoqué. Vérifier que `flutter_secure_storage` fonctionne correctement sur l'appareil.

---

## Flux complet résumé

```
Démarrage app
    │
    ├─ refresh_token présent ET non expiré ?
    │       │
    │       ├─ OUI → access_token expiré bientôt ? → refresh proactif → HomeScreen
    │       │
    │       └─ NON → LoginScreen (PIN uniquement, pas d'OTP)
    │
    │  Pendant l'utilisation
    │       │
    │       └─ Requête API → 401 ?
    │               │
    │               ├─ POST /auth/refresh → succès → sauvegarder tokens → rejouer requête
    │               │
    │               └─ POST /auth/refresh → échec → logout → LoginScreen
```

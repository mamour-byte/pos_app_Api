# Documentation Frontend — Permissions & Avoirs

## Table des matières

1. [Système de permissions](#1-système-de-permissions)
   - [Rôles](#11-rôles)
   - [Permissions disponibles](#12-permissions-disponibles)
   - [Permissions par défaut par rôle](#13-permissions-par-défaut-par-rôle)
   - [Overrides individuels](#14-overrides-individuels)
   - [Récupérer les permissions](#15-récupérer-les-permissions)
   - [Vérification côté front](#16-vérification-côté-front)
   - [Gestion des employés](#17-gestion-des-employés)
2. [Avoirs (Credit Notes)](#2-avoirs-credit-notes)
   - [Concept](#21-concept)
   - [Cycle de vie](#22-cycle-de-vie)
   - [Créer un avoir](#23-créer-un-avoir)
   - [Lister les avoirs](#24-lister-les-avoirs)
   - [Détail d'un avoir](#25-détail-dun-avoir)
   - [Utiliser un avoir sur une nouvelle vente](#26-utiliser-un-avoir-sur-une-nouvelle-vente)
   - [Impact sur les ventes et les stats](#27-impact-sur-les-ventes-et-les-stats)
   - [Codes d'erreur](#28-codes-derreur)

---

## 1. Système de permissions

### 1.1 Rôles

L'application définit 3 rôles fixes. Le rôle est encodé directement dans le JWT au login.

| Rôle | Description |
|---|---|
| `admin` | Propriétaire de l'entreprise. Accès total, non modifiable, non supprimable. |
| `manager` | Responsable de boutique. Accès ventes + produits + rapports de sa boutique. |
| `cashier` | Caissier. Accès caisse + ses propres ventes uniquement. |

> Le rôle se lit depuis le token JWT décodé : `payload.role`

---

### 1.2 Permissions disponibles

| Permission | Description |
|---|---|
| `sales.create` | Enregistrer une vente |
| `sales.view.own` | Voir ses propres ventes uniquement |
| `sales.view.branch` | Voir toutes les ventes de sa boutique |
| `sales.view.all` | Voir les ventes de toutes les boutiques |
| `sales.delete` | Supprimer une vente |
| `products.manage` | Créer, modifier, archiver des produits |
| `products.view` | Consulter la liste des produits |
| `reports.view.own` | Voir ses propres rapports |
| `reports.view.branch` | Voir les rapports de sa boutique |
| `reports.view.all` | Voir les rapports de toutes les boutiques |
| `reports.advanced` | Accéder aux rapports avancés |
| `users.manage` | Créer, modifier, supprimer des employés |
| `branches.manage` | Gérer les boutiques |
| `cash.session.manage` | Ouvrir et fermer la caisse |
| `invoices.generate` | Générer des factures |
| `tickets.print` | Imprimer des tickets de caisse |
| `subscription.manage` | Gérer l'abonnement de l'entreprise |
| `settings.manage` | Modifier les paramètres de l'entreprise |

---

### 1.3 Permissions par défaut par rôle

| Permission | admin | manager | cashier |
|---|:---:|:---:|:---:|
| `sales.create` | ✅ | ✅ | ✅ |
| `sales.view.own` | ✅ | ✅ | ✅ |
| `sales.view.branch` | ✅ | ✅ | ❌ |
| `sales.view.all` | ✅ | ❌ | ❌ |
| `sales.delete` | ✅ | ❌ | ❌ |
| `products.manage` | ✅ | ✅ | ❌ |
| `products.view` | ✅ | ✅ | ✅ |
| `reports.view.own` | ✅ | ✅ | ✅ |
| `reports.view.branch` | ✅ | ✅ | ❌ |
| `reports.view.all` | ✅ | ❌ | ❌ |
| `reports.advanced` | ✅ | ❌ | ❌ |
| `users.manage` | ✅ | ❌ | ❌ |
| `branches.manage` | ✅ | ❌ | ❌ |
| `cash.session.manage` | ✅ | ✅ | ✅ |
| `invoices.generate` | ✅ | ✅ | ✅ |
| `tickets.print` | ✅ | ✅ | ✅ |
| `subscription.manage` | ✅ | ❌ | ❌ |
| `settings.manage` | ✅ | ❌ | ❌ |

> L'admin contourne toujours la vérification côté backend. Ne jamais lui afficher de restrictions côté front.

---

### 1.4 Overrides individuels

Un admin peut accorder ou retirer une permission spécifique à un manager ou cashier, indépendamment des défauts de son rôle.

**Exemple :** un cashier à qui on accorde `sales.view.branch` verra toutes les ventes de sa boutique, même si ce n'est pas dans les défauts cashier.

La liste retournée par `GET /users/me/permissions` est **déjà la liste finale** (défauts du rôle + overrides appliqués). Le front n'a rien à recalculer.

---

### 1.5 Récupérer les permissions

#### Permissions de l'utilisateur connecté

```http
GET /users/me/permissions
Authorization: Bearer <access_token>
```

Réponse :
```json
[
  "sales.create",
  "sales.view.own",
  "sales.view.branch",
  "products.view",
  "cash.session.manage",
  "invoices.generate",
  "tickets.print"
]
```

> Appeler une seule fois au login et stocker dans le state global. Recharger après un changement de permissions par l'admin.

#### Permissions d'un employé (admin uniquement)

```http
GET /users/employees/:id/permissions
Authorization: Bearer <access_token>
```

Réponse : même format, tableau de strings.

---

### 1.6 Vérification côté front

```dart
// State global — charger au login
List<String> userPermissions = [];

// Fonction utilitaire
bool can(String permission) => userPermissions.contains(permission);

// Exemples d'usage dans les widgets
if (can('products.manage'))      // afficher bouton "Ajouter produit"
if (can('reports.view.all'))     // afficher onglet "Tous les rapports"
if (can('users.manage'))         // afficher menu "Employés"
if (can('sales.delete'))         // afficher bouton "Supprimer la vente"
if (can('subscription.manage'))  // afficher menu "Abonnement"
if (can('cash.session.manage'))  // afficher bouton "Ouvrir la caisse"
```

**Règle :** toujours vérifier la permission avant d'afficher un bouton ou d'autoriser la navigation. Si l'utilisateur tente l'action sans permission, le backend retourne `403`.

---

### 1.7 Gestion des employés

Toutes ces routes nécessitent le rôle `admin`.

#### Créer un employé

```http
POST /users/employees
Authorization: Bearer <access_token>

{
  "name": "Jean Dupont",
  "phoneNumber": "+221770000001",
  "pin": "123456",
  "role": "cashier",
  "branchId": "<uuid-boutique>"
}
```

> Erreur `403` si la limite d'utilisateurs du plan d'abonnement est atteinte.

#### Lister les employés

```http
GET /users/employees?page=1&limit=20
Authorization: Bearer <access_token>
```

```json
{
  "data": [
    {
      "id": "<uuid>",
      "name": "Jean Dupont",
      "phoneNumber": "+221770000001",
      "role": "cashier",
      "branchId": "<uuid>",
      "branch": { "id": "<uuid>", "name": "Boutique Principale" },
      "created_at": "2025-01-01T00:00:00.000Z"
    }
  ],
  "meta": { "total": 3, "page": 1, "limit": 20, "totalPages": 1 }
}
```

#### Modifier les permissions d'un employé

```http
POST /users/employees/:id/permissions
Authorization: Bearer <access_token>

{
  "permissions": [
    { "permission": "sales.view.branch", "granted": true },
    { "permission": "products.manage",   "granted": false }
  ]
}
```

Réponse : liste finale des permissions effectives (tableau de strings).

> Envoyer uniquement les permissions à modifier. Les autres gardent les valeurs par défaut du rôle.

#### Supprimer un employé

```http
DELETE /users/employees/:id
Authorization: Bearer <access_token>
```

> Impossible de supprimer un `admin`.

---

## 2. Avoirs (Credit Notes)

### 2.1 Concept

Un avoir est généré depuis une **vente existante** lorsqu'un client retourne un ou plusieurs articles. Il représente un crédit utilisable pour payer une future vente.

- Une vente ne peut avoir **qu'un seul avoir**.
- L'avoir peut couvrir **une partie ou la totalité** des articles de la vente originale.
- Le stock des articles retournés est **automatiquement réintégré**.
- La vente originale **disparaît de l'historique des ventes et de tous les calculs** dès que l'avoir est créé.
- Une nouvelle vente payée avec un avoir **apparaît normalement** dans l'historique et les stats.

---

### 2.2 Cycle de vie

```
Vente A : 5 000 XOF
    │
    ▼
Avoir AV-2025-0001 créé (5 000 XOF)
    │  status: OPEN  —  remainingAmount: 5 000
    │
    │  ➜ Vente A disparaît de l'historique
    │  ➜ Vente A exclue des totaux du jour / mois / semaine
    │
    ▼
Nouvelle Vente B payée avec l'avoir : 3 500 XOF
    │  status: OPEN  —  remainingAmount: 1 500
    │
    │  ➜ Vente B apparaît dans l'historique
    │  ➜ Vente B incluse dans les totaux
    │
    ▼
Nouvelle Vente C payée avec le solde restant : 1 500 XOF
       status: USED  —  remainingAmount: 0
       ➜ Vente C apparaît normalement dans l'historique
```

**Statuts d'un avoir :**

| Statut | Description |
|---|---|
| `OPEN` | Disponible, solde restant > 0 |
| `USED` | Totalement consommé, solde = 0 |
| `CANCELLED` | Annulé manuellement |

---

### 2.3 Créer un avoir

```http
POST /sales/:saleId/credit-note
Authorization: Bearer <access_token>

{
  "reason": "Article défectueux",
  "items": [
    { "productId": "<uuid-produit>", "quantity": 2 }
  ]
}
```

**Champs :**

| Champ | Type | Requis | Description |
|---|---|:---:|---|
| `reason` | string (max 500) | ✅ | Motif du retour |
| `items` | array | ✅ | Au moins 1 élément |
| `items[].productId` | UUID | ✅ | Doit être dans la vente originale |
| `items[].quantity` | integer ≥ 1 | ✅ | Ne peut pas dépasser la quantité vendue |

**Réponse `201` :**
```json
{
  "id": "<uuid>",
  "number": "AV-2025-0001",
  "status": "OPEN",
  "reason": "Article défectueux",
  "totalAmount": 3000,
  "remainingAmount": 3000,
  "createdAt": "2025-06-01T10:00:00.000Z",
  "originalSale": {
    "id": "<uuid>",
    "total": 5000,
    "createdAt": "2025-06-01T09:00:00.000Z"
  },
  "issuedBy": { "id": "<uuid>", "name": "Admin" },
  "items": [
    {
      "productId": "<uuid>",
      "quantity": 2,
      "unitPrice": 1500,
      "totalPrice": 3000,
      "product": { "id": "<uuid>", "name": "Produit X" }
    }
  ],
  "usedOnSale": null
}
```

---

### 2.4 Lister les avoirs

```http
GET /credit-notes
GET /credit-notes?branchId=<uuid>
Authorization: Bearer <access_token>
```

Réponse : tableau d'avoirs (même format que 2.3), triés du plus récent au plus ancien.

> Utiliser `branchId` en query param pour filtrer par boutique.

---

### 2.5 Détail d'un avoir

```http
GET /credit-notes/:id
Authorization: Bearer <access_token>
```

Réponse : même format que 2.3.

Le champ `usedOnSale` sera non-null si l'avoir a été utilisé sur une nouvelle vente :
```json
{
  "usedOnSale": {
    "id": "<uuid>",
    "total": 3000,
    "createdAt": "2025-06-02T11:00:00.000Z"
  }
}
```

---

### 2.6 Utiliser un avoir sur une nouvelle vente

Envoyer une vente normale avec `paymentMethod: "CREDIT_NOTE"` et `creditNoteId`.

```http
POST /sales
Authorization: Bearer <access_token>

{
  "products": [
    { "productId": "<uuid>", "quantity": 1 }
  ],
  "branchId": "<uuid>",
  "paymentMethod": "CREDIT_NOTE",
  "creditNoteId": "<uuid-de-l-avoir>"
}
```

**Règles :**
- L'avoir doit être `OPEN` et appartenir à l'entreprise.
- Le `remainingAmount` de l'avoir doit être ≥ au total de la vente.
- `paymentMethod` doit être `CREDIT_NOTE` si `creditNoteId` est fourni.

**Mise à jour automatique de l'avoir :**
- `remainingAmount` = `remainingAmount - total`
- Si `remainingAmount <= 0` → status passe à `USED`
- Sinon → status reste `OPEN`

**Réponse `201` :** vente créée normalement (même format que `POST /sales`).

---

### 2.7 Impact sur les ventes et les stats

Dès qu'un avoir est créé sur une vente, cette vente est automatiquement exclue de :

| Endpoint | Comportement |
|---|---|
| `GET /sales` | La vente n'apparaît plus dans la liste |
| `GET /sales/today-total` | Montant et nombre déduits |
| `GET /sales/monthly-total` | Idem |
| `GET /sales/weekly-summary` | Idem |
| `GET /sales/monthly-revenue-summary` | Idem |
| Session de caisse — liste live | La vente disparaît de la session du caissier |
| Clôture de caisse — `expectedBalance` | Le montant retourné n'est pas compté dans le solde attendu |

La nouvelle vente créée depuis un avoir est **incluse normalement** dans tous ces calculs.

#### Exception : `GET /sales/:id`

La vente originale reste **accessible en lecture** même après création d'un avoir, pour consultation et audit. La réponse inclut le champ `creditNote` :

```json
{
  "id": "<uuid>",
  "total": 5000,
  "paymentMethod": "CASH",
  "createdAt": "2025-06-01T09:00:00.000Z",
  "creditNote": {
    "id": "<uuid>",
    "number": "AV-2025-0001",
    "status": "OPEN",
    "totalAmount": 3000,
    "createdAt": "2025-06-01T10:00:00.000Z"
  }
}
```

> Si `creditNote != null` → afficher un badge **"Avoir généré"** sur l'écran détail de la vente avec un lien vers l'avoir.

---

### 2.8 Codes d'erreur

| Code HTTP | Message | Cause | Action recommandée |
|---|---|---|---|
| `404` | `Vente introuvable.` | `saleId` invalide ou hors entreprise | Vérifier l'ID |
| `400` | `Un avoir existe déjà pour cette vente.` | Double avoir tenté | Rediriger vers l'avoir existant |
| `400` | `Le produit X ne fait pas partie de la vente originale.` | `productId` absent de la vente | Vérifier les items envoyés |
| `400` | `La quantité retournée (N) dépasse la quantité vendue (M).` | Quantité trop élevée | Corriger la quantité |
| `404` | `Avoir introuvable.` | `id` invalide ou hors entreprise | Vérifier l'ID |
| `400` | `Avoir introuvable, déjà utilisé ou annulé.` | `creditNoteId` invalide ou status ≠ OPEN | Vérifier le statut de l'avoir |
| `400` | `Solde de l'avoir insuffisant. Disponible: X, requis: Y.` | `remainingAmount` < total de la vente | Ajuster les produits ou changer de moyen de paiement |
| `400` | `paymentMethod doit être CREDIT_NOTE quand un creditNoteId est fourni.` | Incohérence entre les champs | Corriger `paymentMethod` |

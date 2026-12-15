# QNAP QVR Pro

Intègre les caméras de **QNAP QVR Pro** (et QVR Elite), l'application de
vidéosurveillance des NAS QNAP, à Gladys, **en local** : une caméra Gladys par
caméra QVR Pro avec son image, l'état d'enregistrement de QVR Pro, un
interrupteur pour l'enregistrement manuel, et une alerte quand QVR Pro perd une
caméra. Aucun compte cloud, rien ne sort de votre réseau.

> **Developed without the hardware: feedback welcome.** Cette intégration a été
> écrite d'après l'API de QVR Pro telle que la parle la bibliothèque libre
> pyqvrpro (utilisée par Home Assistant), avec ses réponses enregistrées, et
> testée contre un QVR Pro simulé, sans NAS QNAP sous la main. Si quelque chose
> ne marche pas comme décrit, ouvrez un ticket sur
> [github.com/guim31/gladys-qvr-pro/issues](https://github.com/guim31/gladys-qvr-pro/issues).

Cette intégration n'est pas affiliée à QNAP. QNAP et QVR Pro sont des marques
de QNAP Systems, Inc.

## Ce qu'il vous faut

- Un NAS QNAP avec **QVR Pro** ou **QVR Elite**, joignable depuis Gladys sur
  votre réseau.
- Un **utilisateur pour Gladys** dans QVR Pro, avec les droits sur les caméras
  (vue en direct, et enregistrement pour en lancer un depuis Gladys). Son compte
  ne doit pas utiliser la vérification en deux étapes : l'intégration ne peut
  pas saisir de code.
- Gladys 5.1 ou plus récent.

## Mise en route

### Réglages

- **Adresse du NAS** : son adresse IP ou son nom, ex. `192.168.1.20`. Une
  adresse complète comme `https://192.168.1.20:443` marche aussi : son schéma et
  son port l'emportent sur les deux réglages suivants.
- **Port** : le port de l'interface web du NAS, 8080 par défaut (443 ou 8081 en
  HTTPS, selon vos réglages).
- **Utiliser HTTPS** : recommandé, sans lui le mot de passe ne voyage
  qu'encodé (base64), pas chiffré. Le certificat auto-signé que le NAS sert par
  défaut est accepté.
- **Nom d'utilisateur** et **Mot de passe** : l'utilisateur créé pour Gladys.
- **Caméras à importer** : numéros de canal tels que QVR Pro les montre, ex.
  `1, 3, 5-8`. Vide : toutes les caméras.
- **Rafraîchissement des images** : fréquence d'envoi de l'image de chaque
  caméra ajoutée dans Gladys (10 s à 15 min, ou « Seulement sur demande » :
  seulement quand Gladys, le widget ou une scène la demande).
- **Langue des noms** : les noms donnés aux fonctionnalités à l'ajout d'une
  caméra (Image, Enregistrement).

Ouvrez ensuite l'onglet **Découverte** de l'intégration : un appareil par
caméra.

### Actions de configuration

- **Vérifier la connexion** : se reconnecte à QVR Pro, même après un mot de
  passe refusé, et liste les caméras importées, en ligne et en enregistrement.
  L'intégration ne réessaie jamais d'elle-même un mot de passe refusé : QTS
  bloque une adresse après quelques échecs de connexion. Corrigez le mot de
  passe et enregistrez, ou utilisez ce bouton.

## Les appareils

Chaque caméra de QVR Pro devient une caméra Gladys, nommée comme dans QVR Pro,
avec :

- **Image** : l'image de la caméra, montrée par la boîte caméra du tableau de
  bord et envoyée par les scènes et les messages. QVR Pro envoie une image en
  pleine taille ; quand elle dépasse les 150 Ko que Gladys accepte,
  l'intégration la réduit.
- **Enregistrement** : si QVR Pro enregistre cette caméra en ce moment (tout
  enregistrement : planning, alarme ou manuel). Allumez-le pour lancer un
  **enregistrement manuel** dans QVR Pro, éteignez-le pour l'arrêter. L'éteindre
  ne met fin qu'à un enregistrement manuel : un planning d'enregistrement de QVR
  Pro continue, et l'état reste alors allumé.
- **En ligne** : que QVR Pro joigne la caméra se lit sur le badge de l'appareil
  (local ou injoignable) et par le déclencheur « QVR Pro : caméra hors ligne »,
  pas par une fonctionnalité.

## Tableau de bord

Le widget **Caméra QVR Pro** montre, pour la caméra choisie dans ses réglages,
l'image et son heure, les états Enregistrement et En ligne, un bouton pour
lancer ou arrêter l'enregistrement manuel, et un bouton « Nouvelle image ».
Chaque bouton a un réglage pour le masquer (**Afficher le bouton
d'enregistrement**, **Afficher le bouton nouvelle image**).

## Scènes

### Déclencheurs

- **QVR Pro : caméra hors ligne** : QVR Pro perd une caméra, ou QVR Pro
  lui-même ne répond plus (deux lectures de la liste des caméras ratées de
  suite, une minute environ). Filtre sur une caméra, ou vide pour toutes.
  Variable : le nom de la caméra.

### Actions

- **QVR Pro : enregistrer un moment** : lance un enregistrement manuel d'une
  caméra, arrêté tout seul après la durée choisie (1 minute à 1 heure). La fin
  est gardée sur le disque de l'intégration : un redémarrage entre-temps
  l'arrête quand même.
- **QVR Pro : rafraîchir l'image** : envoie tout de suite une nouvelle image de
  la caméra à Gladys, pour qu'un « Envoyer une image de caméra » qui suit montre
  ce moment-là.

Pour lancer ou arrêter un enregistrement sans limite de durée, utilisez
« Contrôler un appareil » sur la fonctionnalité Enregistrement.

### Idées de scènes

- L'alarme se déclenche : **QVR Pro : enregistrer un moment** (10 minutes) sur
  toutes les caméras extérieures, puis un message avec l'image.
- On sonne : **QVR Pro : rafraîchir l'image** sur la caméra de la porte, puis
  « Envoyer une image de caméra ».
- **QVR Pro : caméra hors ligne** : une notification, la caméra est peut-être
  débranchée ou masquée.

## Rafraîchissement et limites

La liste des caméras (noms, en ligne, enregistrement) est lue toutes les 30
secondes ; une commande est vérifiée 5 secondes après. Les images suivent le
**Rafraîchissement des images**, une toutes les 5 secondes par caméra au plus.
Tout reste sur votre réseau : QVR Pro n'a pas de quota pour les requêtes
locales, mais chaque connexion écrit une ligne dans le journal des connexions
du NAS, donc la session est gardée tant que QVR Pro l'accepte.

## Dépannage

- « QVR Pro ne répond pas » : vérifiez l'adresse et le port (celui de
  l'interface web du NAS), et que Gladys joint le NAS.
- « Quelque chose répond, mais pas comme QVR Pro » : mauvais port, HTTPS coché
  sur un port HTTP (ou l'inverse), ou QVR Pro pas installé.
- « a refusé l'utilisateur ou le mot de passe » : corrigez-les et enregistrez.
  Si QTS a bloqué l'adresse de Gladys après des échecs, débloquez-la dans
  Panneau de configuration → Sécurité → Protection de l'accès IP.
- « vérification en deux étapes » : créez pour Gladys un utilisateur sans elle.
- « Le compte n'a pas ce droit » : donnez à l'utilisateur les droits sur les
  caméras dans QVR Pro, puis utilisez **Vérifier la connexion**.
- Logs : passez le niveau de log de l'intégration en debug pour voir chaque
  requête (jamais le mot de passe ni la session).

## Limites

- Ni vidéo en direct ni événements de mouvement : l'API utilisée ici ne donne
  que les images et l'état d'enregistrement.
- Le sens des états des caméras vient de réponses enregistrées
  (`NVR_CAM_CONNECT_IDLE`, `NOT_RECORDING`) ; les autres valeurs de QVR Pro ne
  sont pas documentées et sont devinées (un état qui dit « fail » ou
  « disconnect » est hors ligne, tout « recording » enregistre). Vos retours sont
  les bienvenus.
- Arrêter un enregistrement depuis Gladys ne met fin qu'à un enregistrement
  manuel.
- Développée et testée sans NAS QNAP (voir plus haut).

## Crédits

Appels de l'API et réponses de test tirés de
[pyqvrpro](https://github.com/oblogic7/pyqvrpro) (MIT, Matt Snyder), la
bibliothèque de l'intégration Home Assistant `qvr_pro` (Apache 2.0).

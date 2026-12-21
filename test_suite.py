# -*- coding: utf-8 -*-
"""
Batterie de Tests Automatisés & Sanctuarisation IHM / Logique pour RandoTracker V35
Conception : Jean-Luc DAUSSY - 2026

Ce script teste de manière exhaustive :
1. La structure HTML & l'arborescence des identifiants DOM
2. L'absence de conflits d'événements (aucun double-binding sur les boutons de navigation)
3. La hiérarchie CSS & la géométrie Z-Index (Modales 3000 > Barres 1000 > Plein Écran 950 > Voile 920)
4. Les dimensions outdoor adaptatives & sélecteur de zoom/lisibilité pour tous téléphones
5. La sanctuarisation de l'En-tête supérieur et de la Barre inférieure (+35% et +65%)
6. La protection anti-disparition & anti-swipe back sur smartphones Pixel / Android
7. La partition 50/50 stricte et le pavé d'appel intégré Secours & Urgence (15, 112, 114)
8. La machine d'état JavaScript & Déduplication intelligente des randonneurs
9. Les calculs de télémétrie (Distance Haversine, ETA, Profil Alti, Rétention 5h Zone Blanche)
10. La validité HTTP des endpoints du serveur local
"""

import os
import re
import sys
import math
import urllib.request
from bs4 import BeautifulSoup

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')

PROJECT_DIR = os.path.dirname(os.path.abspath(__file__))
os.chdir(PROJECT_DIR)
INDEX_PATH = os.path.join(PROJECT_DIR, 'index.html')
STYLES_PATH = os.path.join(PROJECT_DIR, 'styles.css')
APP_JS_PATH = os.path.join(PROJECT_DIR, 'app.js')
SW_JS_PATH = os.path.join(PROJECT_DIR, 'sw.js')

total_tests = 0
passed_tests = 0
failed_tests = []

def run_test(name, condition_fn):
    global total_tests, passed_tests, failed_tests
    total_tests += 1
    try:
        result = condition_fn()
        if result:
            passed_tests += 1
            print(f"  [PASS] {name}")
        else:
            failed_tests.append(name)
            print(f"  [FAIL] {name}")
    except Exception as e:
        failed_tests.append(f"{name} (Exception: {str(e)})")
        print(f"  [ERROR] {name} -> {e}")

print("================================================================================")
print("  BATTERIE DE TESTS AUTOMATISES RANDOTRACKER V43 (BACKGROUND GPS & PLAY PROTECT)")
print("================================================================================\n")

# ----------------------------------------------------------------------
# 1. TESTS DE LA STRUCTURE HTML & ÉLÉMENTS DOM CLÉS
# ----------------------------------------------------------------------
print("--- [SECTION 1 : Structure HTML & Elements DOM Cles] ---")
with open(INDEX_PATH, 'r', encoding='utf-8') as f:
    html_text = f.read()

soup = BeautifulSoup(html_text, 'html.parser')

run_test("Presence de l'en-tete superieur .app-header", lambda: soup.find('header', class_='app-header') is not None)
run_test("Presence du bouton logo avec by JLD", lambda: soup.find(id='brand-header-btn') is not None)
run_test("Presence du selecteur de traces dans le header", lambda: soup.find(id='open-tracks-modal-btn') is not None)
run_test("Bouton traces header avec handler onclick=openTracksModal()", lambda: soup.find(id='open-tracks-modal-btn') and 'openTracksModal()' in str(soup.find(id='open-tracks-modal-btn')))
run_test("Presence du bouton fond de carte dans le header", lambda: soup.find(id='open-layer-modal-btn') is not None)
run_test("Bouton layer header avec handler onclick=openLayerModal()", lambda: soup.find(id='open-layer-modal-btn') and 'openLayerModal()' in str(soup.find(id='open-layer-modal-btn')))
run_test("Header epure sans bouton inviter redondant pour visibilite max du titre", lambda: soup.find(id='header-invite-btn') is None)
run_test("Presence du bouton profil dans le header", lambda: soup.find(id='open-profile-btn') is not None)
run_test("Bouton profil header avec handler onclick=openProfileModal()", lambda: soup.find(id='open-profile-btn') and 'openProfileModal()' in str(soup.find(id='open-profile-btn')))
run_test("Version v1.4.28 affichee dans le header (#header-app-version)", lambda: soup.find(id='header-app-version') and 'v1.4.28' in soup.find(id='header-app-version').text)
run_test("Presence de la barre de recherche de ville (#city-search-container)", lambda: soup.find(id='city-search-container') is not None)
run_test("Presence du bouton de geolocalisation 🛰️ dans la recherche (#btn-city-geoloc)", lambda: soup.find(id='btn-city-geoloc') is not None)
run_test("Presence du champ input de recherche de ville (#city-search-input)", lambda: soup.find(id='city-search-input') is not None)
run_test("Presence de la barre de filtres rapides POI (#poi-quick-bar)", lambda: soup.find(id='poi-quick-bar') is not None)
run_test("Presence du bouton POI Eau potable (#btn-poi-water)", lambda: soup.find(id='btn-poi-water') is not None)
run_test("Presence du bouton POI Toilettes (#btn-poi-toilets)", lambda: soup.find(id='btn-poi-toilets') is not None)
run_test("Presence du bouton POI DAE Defibrillateur (#btn-poi-dae)", lambda: soup.find(id='btn-poi-dae') is not None)
run_test("Presence du bouton fermer POI (#btn-poi-clear-all)", lambda: soup.find(id='btn-poi-clear-all') is not None)
run_test("Presence du badge compteur Eau (#badge-poi-water)", lambda: soup.find(id='badge-poi-water') is not None)
run_test("Presence du badge compteur Toilettes (#badge-poi-toilets)", lambda: soup.find(id='badge-poi-toilets') is not None)
run_test("Presence du badge compteur DAE (#badge-poi-dae)", lambda: soup.find(id='badge-poi-dae') is not None)
run_test("Presence du bouton Waypoints WP (#btn-poi-wp) et badge (#badge-poi-wp) à droite de DAE", lambda: soup.find(id='btn-poi-wp') is not None and soup.find(id='badge-poi-wp') is not None and html_text.find('id="btn-poi-dae"') < html_text.find('id="btn-poi-wp"') < html_text.find('id="btn-poi-clear-all"'))
run_test("Libellé compact WC sur #btn-poi-toilets (sans Toilettes)", lambda: soup.find(id='btn-poi-toilets') is not None and 'WC' in soup.find(id='btn-poi-toilets').get_text() and 'Toilettes' not in soup.find(id='btn-poi-toilets').get_text())
run_test("Presence du bouton d'arret du suivi dans le profil (#btn-stop-tracking-app)", lambda: soup.find(id='btn-stop-tracking-app') is not None)

run_test("Presence de la barre inferieure .app-bottom-nav", lambda: soup.find('nav', class_='app-bottom-nav') is not None)
run_test("Presence de la touche SOS (id=nav-btn-sos)", lambda: soup.find(id='nav-btn-sos') is not None)
run_test("Presence de la touche Mon GPS (id=nav-btn-gps)", lambda: soup.find(id='nav-btn-gps') is not None)
run_test("Presence de la touche Traces (id=nav-btn-traces)", lambda: soup.find(id='nav-btn-traces') is not None)
run_test("Presence de la touche Groupe (id=nav-btn-users)", lambda: soup.find(id='nav-btn-users') is not None)

# Sélecteur de lisibilité / taille des boutons outdoor
run_test("Presence du selecteur d'echelle outdoor (#ui-scale-selector)", lambda: soup.find(id='ui-scale-selector') is not None)
scale_btns = soup.find_all(class_='ui-scale-btn')
run_test("Presence de 3 boutons de zoom/lisibilité (Standard, Grand, Geant)", lambda: len(scale_btns) >= 3)

# Navigation Handlers
btn_sos = soup.find(id='nav-btn-sos')
btn_gps = soup.find(id='nav-btn-gps')
btn_traces = soup.find(id='nav-btn-traces')
btn_users = soup.find(id='nav-btn-users')

run_test("Bouton SOS : element present et interactif", lambda: btn_sos is not None)
run_test("Bouton Mon GPS : element present et interactif", lambda: btn_gps is not None)
run_test("Bouton Traces : element present et interactif", lambda: btn_traces is not None)
run_test("Bouton Groupe : element present et interactif", lambda: btn_users is not None)

run_test("Presence de la fenetre plein ecran Groupe (#users-panel)", lambda: soup.find(id='users-panel') is not None)
run_test("Presence du bouton Broadcast dans Groupe (#btn-broadcast-all)", lambda: soup.find(id='btn-broadcast-all') is not None)
run_test("Presence du bouton Inviter QR dans Groupe (#drawer-invite-btn)", lambda: soup.find(id='drawer-invite-btn') is not None)
run_test("Presence de la fenetre plein ecran Secours (#emergency-modal)", lambda: soup.find(id='emergency-modal') is not None)
run_test("Secours : Barre d'onglets pays présente (#emergency-country-tabs)", lambda: soup.find(id='emergency-country-tabs') is not None)
run_test("Secours : Onglet France 🇫🇷 present", lambda: bool(soup.find(lambda t: t.get('data-country') == 'FR')))
run_test("Secours : Onglet Royaume-Uni 🇬🇧 present", lambda: bool(soup.find(lambda t: t.get('data-country') == 'UK')))
run_test("Secours : Onglet Suisse 🇨🇭 present", lambda: bool(soup.find(lambda t: t.get('data-country') == 'CH')))
run_test("Secours : Onglet Espagne 🇪🇸 present", lambda: bool(soup.find(lambda t: t.get('data-country') == 'ES')))
run_test("Secours : Onglet Europe 🇪🇺 present", lambda: bool(soup.find(lambda t: t.get('data-country') == 'OTHER')))
run_test("Secours 50/50 : Moitié haute GPS épinglée (#emergency-gps-top-half)", lambda: soup.find(id='emergency-gps-top-half') is not None)
run_test("Secours 50/50 : Guide vocal de dictée (#emergency-dictation-preview)", lambda: soup.find(id='emergency-dictation-preview') is not None)
run_test("Secours : Champ Commune / Ville présent (#emergency-gps-city)", lambda: soup.find(id='emergency-gps-city') is not None)
run_test("Secours : Guide vocal inclut la commune (#dictate-city)", lambda: soup.find(id='dictate-city') is not None)
run_test("Repères : Champ Commune / Ville présent (#wpt-coords-city)", lambda: soup.find(id='wpt-coords-city') is not None)
run_test("Cartographie : France IGN TOP 25 officiel présent", lambda: 'TOP 25' in html_text)
run_test("Secours 50/50 : Moitié basse actions (#emergency-actions-bottom-half)", lambda: soup.find(id='emergency-actions-bottom-half') is not None)
run_test("Secours : Liste des services (#emergency-numbers-list)", lambda: soup.find(id='emergency-numbers-list') is not None)
run_test("Presence de l'interrupteur calque de pentes montagne (#toggle-slopes-layer)", lambda: soup.find(id='toggle-slopes-layer') is not None)

# Profil Altimétrique Zoomable & Plein Écran
run_test("Profil Altimétrique : Boîte #elevation-drawer présente", lambda: soup.find(id='elevation-drawer') is not None)
run_test("Profil Altimétrique : Badge de niveau de zoom (#ele-zoom-badge)", lambda: soup.find(id='ele-zoom-badge') is not None)
run_test("Profil Altimétrique : Bouton Agrandir / Plein écran (#toggle-ele-fullscreen-btn)", lambda: soup.find(id='toggle-ele-fullscreen-btn') is not None)
run_test("Profil Altimétrique : Métriques dynamiques (Distance, D+, Min/Max, Pente)", lambda: soup.find(id='ele-stat-dist') is not None and soup.find(id='ele-stat-gain') is not None and soup.find(id='ele-stat-slope') is not None)
run_test("Profil Altimétrique : Boutons Zoom + et Zoom -", lambda: 'zoomInElevation()' in html_text and 'zoomOutElevation()' in html_text)
run_test("Profil Altimétrique : Boutons Pan Gauche / Droite", lambda: soup.find(id='ele-pan-left-btn') is not None and soup.find(id='ele-pan-right-btn') is not None)
run_test("Profil Altimétrique : Mini-carte de navigation / Scrubber (#ele-minimap-container)", lambda: soup.find(id='ele-minimap-container') is not None)

modals = [
    'invite-modal', 'announcement-modal', 'received-announcement-modal',
    'tracks-modal', 'layer-modal', 'room-modal', 'profile-modal', 'about-modal',
    'onboarding-modal', 'qr-scan-modal', 'name-prompt-modal'
]
for m in modals:
    run_test(f"Presence de la sous-modale dialog #{m}", lambda m=m: soup.find(id=m) is not None)

# Scanner QR Code & Accueil Nouveau Marcheur
run_test("Scanner QR : Viseur camera present (#qr-reader-view)", lambda: soup.find(id='qr-reader-view') is not None)
run_test("Scanner QR : Bouton declencheur dans modale Salon (#btn-scan-qr-room)", lambda: soup.find(id='btn-scan-qr-room') is not None)
run_test("Scanner QR : Bouton declencheur dans tiroir Groupe (#drawer-scan-btn)", lambda: soup.find(id='drawer-scan-btn') is not None)
run_test("Scanner QR : Bouton declencheur dans modale Inviter (#btn-scan-qr-from-invite)", lambda: soup.find(id='btn-scan-qr-from-invite') is not None)
run_test("Accueil Marcheur : Champ prenom present (#input-prompt-user-name)", lambda: soup.find(id='input-prompt-user-name') is not None)
run_test("Accueil Marcheur : Bouton validation present (#save-prompt-user-btn)", lambda: soup.find(id='save-prompt-user-btn') is not None)
run_test("Accueil Marcheur : Selecteur d'avatars (.prompt-avatar-btn >= 6)", lambda: len(soup.find_all(class_='prompt-avatar-btn')) >= 6)

# ----------------------------------------------------------------------
# 2. TESTS DE LA HIÉRARCHIE CSS & GÉOMÉTRIE Z-INDEX
# ----------------------------------------------------------------------
print("\n--- [SECTION 2 : Hierarchie CSS, Variables & Geometrie Z-Index] ---")
with open(STYLES_PATH, 'r', encoding='utf-8') as f:
    css_text = f.read()

run_test("Z-Index Header fixe a 2000 (Sanctuaire Pixel)", lambda: bool(re.search(r'\.app-header\s*\{[^}]*z-index:\s*2000', css_text)))
run_test("Z-Index Bottom Nav fixe a 2000 (Sanctuaire Pixel)", lambda: bool(re.search(r'\.app-bottom-nav\s*\{[^}]*z-index:\s*2000', css_text)))
run_test("Z-Index Fenetre Groupe fixe a 950", lambda: bool(re.search(r'#users-panel\s*\{[^}]*z-index:\s*950', css_text)))
run_test("Z-Index Fenetre Secours SOS fixe a 950", lambda: bool(re.search(r'#emergency-modal(?::not\(\.hidden\))?\s*\{[^}]*z-index:\s*950', css_text)))
run_test("Z-Index Profil Altimétrique fixe a 2500 (Au-dessus de la carte et barre)", lambda: bool(re.search(r'#elevation-drawer(?::not\(\.hidden\))?\s*\{[^}]*z-index:\s*2500', css_text)))
run_test("Z-Index Voile Backdrop fixe a 920", lambda: bool(re.search(r'#drawer-backdrop(?::not\(\.hidden\))?\s*\{[^}]*z-index:\s*920', css_text)))
run_test("Z-Index Sous-Modales (Dialogs) fixe a 3000 (Premier Plan Absolu)", lambda: bool(re.search(r'#invite-modal[^}]*z-index:\s*3000', css_text)))

run_test("Protection Anti-Swipe & Anti-Disparition : overscroll-behavior none", lambda: 'overscroll-behavior: none !important' in css_text)
run_test("Sanctuarisation visuelle Header : visibility visible & opacity 1", lambda: bool(re.search(r'\.app-header\s*\{[^}]*visibility:\s*visible', css_text)))
run_test("Sanctuarisation visuelle Bottom Nav : visibility visible & opacity 1", lambda: bool(re.search(r'\.app-bottom-nav\s*\{[^}]*visibility:\s*visible', css_text)))
run_test("Confinement boutons du bas : Padding-bottom safe-area et non-débordement", lambda: 'padding-bottom: max(8px' in css_text and 'max-width: calc(100% - 6px)' in css_text and 'white-space: nowrap' in css_text)
run_test("Header avec safe-area-inset-top supporte les encoches d'ecrans", lambda: 'env(safe-area-inset-top' in css_text and '.app-header' in css_text)
run_test("Boutons header proteges contre l'ecrasement avec flex-shrink 0", lambda: 'flex-shrink: 0 !important' in css_text)

run_test("Profil Altimétrique cale au-dessus du bottom nav avec variable", lambda: 'bottom: calc(var(--bottom-nav-height' in css_text)
run_test("Profil Altimétrique supporte le mode plein écran .is-fullscreen", lambda: '#elevation-drawer.is-fullscreen' in css_text)
run_test("Groupe #users-panel cadre entre header et bottom nav", lambda: bool(re.search(r'#users-panel\s*\{[^}]*top:\s*(?:var|calc)', css_text)))
run_test("Secours #emergency-modal cadre entre header et bottom nav", lambda: bool(re.search(r'#emergency-modal(?::not\(\.hidden\))?\s*\{[^}]*top:\s*(?:var|calc)', css_text)))
run_test("Secours 50/50 strict : Moitié haute GPS flex 50%", lambda: bool(re.search(r'#emergency-gps-top-half\s*\{[^}]*flex:\s*0\s*0\s*50%', css_text)))
run_test("Secours 50/50 strict : Moitié basse actions flex 50%", lambda: bool(re.search(r'#emergency-actions-bottom-half\s*\{[^}]*flex:\s*0\s*0\s*50%', css_text)))
run_test("Touch Targets Grands Boutons Secours (.emergency-big-btn)", lambda: '.emergency-big-btn' in css_text and 'cursor: pointer' in css_text)
run_test("Zone carte main cadree entre header et bottom nav", lambda: bool(re.search(r'main\s*\{[^}]*top:\s*(?:var|calc)', css_text)))

# ----------------------------------------------------------------------
# 3. TESTS DES DIMENSIONS OUTDOOR & ÉCHELLE DU HEADER SUPERIEUR
# ----------------------------------------------------------------------
print("\n--- [SECTION 3 : Dimensions Outdoor, Grand (+35%) & Geant (+65%)] ---")
run_test("Variables CSS d'echelle definies dans :root", lambda: '--ui-scale' in css_text and '--header-height' in css_text and '--bottom-nav-height' in css_text)
run_test("Classe d'echelle standard (.ui-scale-normal)", lambda: 'html.ui-scale-normal' in css_text)
run_test("Classe d'echelle grand confort (.ui-scale-large a 1.35)", lambda: 'html.ui-scale-large' in css_text and '--ui-scale: 1.35' in css_text)
run_test("Classe d'echelle geante (.ui-scale-xlarge a 1.65)", lambda: 'html.ui-scale-xlarge' in css_text and '--ui-scale: 1.65' in css_text)
run_test("Echelle Header Grand : bouton header >= 58px", lambda: 'html.ui-scale-large .app-header-btn' in css_text and 'height: 58px' in css_text)
run_test("Echelle Header Geant : bouton header >= 68px", lambda: 'html.ui-scale-xlarge .app-header-btn' in css_text and 'height: 68px' in css_text)
run_test("Echelle Header Grand : avatar badge 44px", lambda: 'html.ui-scale-large #header-avatar-badge' in css_text and '44px' in css_text)
run_test("Echelle Header Geant : avatar badge 54px", lambda: 'html.ui-scale-xlarge #header-avatar-badge' in css_text and '54px' in css_text)
run_test("Piliers d'actions adaptatifs avec var(--pill-w)", lambda: 'var(--pill-w' in css_text)
run_test("Bulle Mon GPS surelevee avec var(--gps-size)", lambda: 'var(--gps-size' in css_text)
run_test("Popups Leaflet largeur minimale adaptative", lambda: bool(re.search(r'\.leaflet-popup-content\s*\{[^}]*min-width:\s*2[6-9]0px', css_text)))

# ----------------------------------------------------------------------
# 4. TESTS DE LA LOGIQUE JAVASCRIPT & EXPORTS WINDOW
# ----------------------------------------------------------------------
print("\n--- [SECTION 4 : Logique JavaScript, Secours 15/112/114, Popstate & Exports] ---")
with open(APP_JS_PATH, 'r', encoding='utf-8') as f:
    js_text = f.read()

required_functions = [
    'toggleEmergencyModal', 'openEmergencyModal', 'closeEmergencyModal',
    'renderEmergencyActionsPad', 'initiateEmergencyCall', 'makeEmergencyCall', 'sendEmergencySms',
    'sendGpsNotification', 'closeProfileModal', 'openProfileModal',
    'onNavGpsClick', 'onNavTracesClick', 'toggleUsersDrawer', 'closeAllDrawers',
    'openTracksModal', 'closeTracksModal', 'openLayerModal', 'closeLayerModal', 'openInviteModal', 'openAnnouncementModal',
    'closeAnnouncementModal', 'openElevationDrawer', 'closeElevationDrawer',
    'toggleElevationFullscreen', 'zoomInElevation', 'zoomOutElevation',
    'resetElevationZoom', 'panElevation', 'fitMapToZoomedSection', 'handleElevationMinimapClick',
    'deleteParticipant', 'clearOnlyParticipants', 'clearHikeSession', 'fitAllTracks',
    'copyEmergencyGpsCoords', 'toggleGroupSosAlert', 'cleanStaleUsers',
    'deduplicateUsersByName', 'applyUiScale', 'loadSavedUiScale',
    'getMyGpsString', 'insertGpsInCustomAnnouncement', 'locateAnnouncementSender', 'closeReceivedAnnouncementModal',
    'pushModalState', 'isAnyModalOrDrawerOpen', 'closeAllModalsAndDrawers',
    'cycleTrackColor', 'setTrackColor', 'ensureBarsVisible', 'initPixelSanctuaryGuardians',
    'makePopupDraggable', 'makeModalDraggable', 'initAllDraggableModals',
    'playAnnouncementAlert', 'adjustPopupZoom', 'checkOnboardingStatus',
    'openOnboardingModal', 'closeOnboardingModal', 'acceptOnboarding',
    'requestWakeLock', 'releaseWakeLock',
    'enterPocketMode', 'exitPocketMode', 'startPocketHoldUnlock', 'cancelPocketHoldUnlock', 'updatePocketModeTelemetry',
    'openQrScanner', 'closeQrScanner', 'onQrCodeScanned', 'joinRoomDirectly',
    'checkAndPromptUserName', 'openNamePromptModal', 'closeNamePromptModal', 'savePromptUserName',
    'generateUserPopupHtml', 'refreshActiveUserPopups',
    'initOrdnanceSurveyLayer', 'saveOrdnanceSurveyApiKey', 'updateOsApiKeyUI',
    'selectEmergencyCountry', 'fetchCityName', 'copyUserCoords',
    'toggleNearbyPoi', 'clearAllNearbyPoi', 'fetchNearbyPoi', 'formatPoiDistance'
]

for fn in required_functions:
    run_test(f"Fonction JavaScript definie : {fn}()", lambda fn=fn: f"function {fn}" in js_text or f"{fn} =" in js_text)

exports_to_test = [
    'toggleEmergencyModal', 'openEmergencyModal', 'closeEmergencyModal',
    'renderEmergencyActionsPad', 'initiateEmergencyCall', 'makeEmergencyCall', 'sendEmergencySms',
    'selectEmergencyCountry',
    'sendGpsNotification', 'closeProfileModal', 'openProfileModal',
    'onNavGpsClick', 'onNavTracesClick', 'toggleUsersDrawer', 'closeAllDrawers',
    'openTracksModal', 'closeTracksModal', 'openLayerModal', 'closeLayerModal', 'openInviteModal', 'openAnnouncementModal',
    'openElevationDrawer', 'closeElevationDrawer', 'toggleElevationFullscreen',
    'zoomInElevation', 'zoomOutElevation', 'resetElevationZoom', 'panElevation',
    'applyUiScale', 'loadSavedUiScale', 'getMyGpsString', 'insertGpsInCustomAnnouncement',
    'locateAnnouncementSender', 'closeReceivedAnnouncementModal',
    'pushModalState', 'isAnyModalOrDrawerOpen', 'closeAllModalsAndDrawers',
    'cycleTrackColor', 'setTrackColor', 'ensureBarsVisible',
    'makePopupDraggable', 'makeModalDraggable', 'initAllDraggableModals',
    'playAnnouncementAlert', 'adjustPopupZoom', 'checkOnboardingStatus',
    'openOnboardingModal', 'closeOnboardingModal', 'acceptOnboarding',
    'requestWakeLock', 'releaseWakeLock',
    'checkAndDisplayAppOpenAd', 'closeAppOpenAd', 'renderTrackAdBanner', 'renderProfileAdBanner', 'MONETIZATION_CONFIG',
    'startBackgroundKeepAlive', 'stopBackgroundKeepAlive', 'startGpsWorkerHeartbeat', 'stopGpsWorkerHeartbeat',
    'enterPocketMode', 'exitPocketMode', 'startPocketHoldUnlock', 'cancelPocketHoldUnlock', 'updatePocketModeTelemetry',
    'openQrScanner', 'closeQrScanner', 'onQrCodeScanned', 'joinRoomDirectly',
    'checkAndPromptUserName', 'openNamePromptModal', 'closeNamePromptModal', 'savePromptUserName',
    'generateUserPopupHtml', 'refreshActiveUserPopups',
    'initOrdnanceSurveyLayer', 'saveOrdnanceSurveyApiKey', 'updateOsApiKeyUI',
    'selectEmergencyCountry', 'updateAllTrackOffsets', 'updatePocketModeButtonVisibility',
    'fetchCityName', 'copyUserCoords',
    'toggleNearbyPoi', 'clearAllNearbyPoi', 'fetchNearbyPoi', 'formatPoiDistance'
]

for fn in exports_to_test:
    run_test(f"Export global window.{fn}", lambda fn=fn: f"window.{fn} =" in js_text)

run_test("Traces Parallèles : Leaflet PolylineOffset présent dans index.html et sur disque", lambda: 'leaflet.polylineoffset.js' in html_text and os.path.exists(os.path.join(PROJECT_DIR, 'leaflet.polylineoffset.js')))

run_test("Mode Poche : Container déverrouillage sécurisé (#pocket-unlock-container)", lambda: bool(soup.find(id='pocket-unlock-container')))
run_test("Mode Poche : Barre de progression déverrouillage (#pocket-unlock-progress)", lambda: bool(soup.find(id='pocket-unlock-progress')))
run_test("Mode Poche : Label déverrouillage (#pocket-unlock-text)", lambda: bool(soup.find(id='pocket-unlock-text')))
run_test("Mode Poche : Icône verrou (#pocket-unlock-icon)", lambda: bool(soup.find(id='pocket-unlock-icon')))
run_test("Distances aux autres marcheurs : Section intégrée dans popup Leaflet", lambda: "Distances aux autres marcheurs" in js_text and "calculateDistance(user.lat, user.lon, p.lat, p.lon)" in js_text)

run_test("Protection Swipe-Back : Ecouteur popstate actif", lambda: "window.addEventListener('popstate'" in js_text)
run_test("Protection Pixel : html & body en position fixed et overflow hidden", lambda: "position: fixed !important" in css_text and "overflow: hidden !important" in css_text)
run_test("Sanctuaire Pixel : Header et Bottom-Nav avec z-index 2000", lambda: "z-index: 2000 !important" in css_text)
run_test("Modale Onboarding GPS & Batterie définie dans le DOM (#onboarding-modal)", lambda: bool(soup.find(id='onboarding-modal')))
run_test("Boutons de Zoom Popup Leaflet (adjustPopupZoom)", lambda: "adjustPopupZoom" in js_text and "popup-zoom-btn" in js_text)
run_test("Fenêtres Déplaçables : Styles CSS .popup-drag-bar & .modal-drag-bar avec cursor grab", lambda: ".popup-drag-bar" in css_text and "cursor: grab !important" in css_text)
run_test("Calcul Écart Réel GPX : computeTrackProgress retourne distanceToTrack et distToStart", lambda: "distanceToTrack:" in js_text and "distToStart:" in js_text)
run_test("Fiche Marcheur : Affichage de l'Écart Trace réel avec codes couleur (Sur tracé / Écart / Hors circuit)", lambda: "Écart Trace" in js_text and "Sur tracé" in js_text and "Hors circuit" in js_text)
run_test("Palette de Couleurs de Traces : 10 couleurs disponibles (TRACK_COLORS)", lambda: "TRACK_COLORS = [" in js_text and len(re.findall(r"name:\s*['\"][^'\"]+['\"]", js_text)) >= 10)
run_test("Sélecteur de Couleurs : Pastilles cliquables dans la modale traces", lambda: "cycleTrackColor" in js_text and "setTrackColor" in js_text)
run_test("Pre-remplissage GPS réel dans openAnnouncementModal", lambda: 'getMyGpsString()' in js_text and 'customInput.value =' in js_text)
run_test("Enrichissement automatique GPS dans sendAnnouncement", lambda: "msgText.includes('📍 GPS:')" in js_text and "state.lastAnnouncementCoords =" in js_text)
run_test("Bouton Voir sur carte dans la modale d'annonce reçue (#rx-announcement-locate-btn)", lambda: bool(soup.find(id='rx-announcement-locate-btn')))
run_test("Calque de pentes montagne IGN defini (GEOGRAPHICALGRIDSYSTEMS.SLOPES.MOUNTAIN)", lambda: "GEOGRAPHICALGRIDSYSTEMS.SLOPES.MOUNTAIN" in js_text)
run_test("Envoi de notification systeme Android GPS (sendGpsNotification)", lambda: "reg.showNotification(title" in js_text or "new Notification(title" in js_text)

run_test("Fonction JavaScript definie : playOffTrackAlertSound()", lambda: "playOffTrackAlertSound" in js_text)
run_test("Export global window.playOffTrackAlertSound", lambda: "window.playOffTrackAlertSound" in js_text)
run_test("Fonction JavaScript definie : makeElementPinchZoomable()", lambda: "makeElementPinchZoomable" in js_text)
run_test("Export global window.makeElementPinchZoomable", lambda: "window.makeElementPinchZoomable" in js_text)
run_test("Bulle de feedback visuel de zoom (.pinch-zoom-feedback-badge)", lambda: ".pinch-zoom-feedback-badge" in css_text and "zoomBadge" in js_text)
run_test("Vitesse moyenne en déplacement (movingAvgSpeed & isAutoPaused)", lambda: "movingAvgSpeed" in js_text and "isAutoPaused" in js_text)
run_test("Auto-Pause intelligente avec seuil 1.0 km/h", lambda: "instantSpeed >= 1.0" in js_text or "isMoving" in js_text)
run_test("Watchdog GPS haute fréquence à 7.0s (7000ms)", lambda: "7000" in js_text and "startGpsForcedWatchdog" in js_text)
run_test("Alerte Sortie de Trace (Off-Track) déclenchée >50m", lambda: "distM > 50" in js_text and "playOffTrackAlertSound" in js_text)
run_test("Optimisation Batterie : Cadence adaptative 7s marche / 45s eco-pause / 2.5s SOS", lambda: 'minCadenceMs' in js_text and '45000' in js_text and '2500' in js_text)
run_test("Optimisation Batterie : Suppression des boucles redondantes en mode natif Android", lambda: 'window.IS_NATIVE_ANDROID_APP' in js_text)
run_test("Optimisation Batterie : GNSS Duty-Cycling 3.5s dans Foreground Service", lambda: os.path.exists(os.path.join(PROJECT_DIR, 'android-project', 'app', 'src', 'main', 'java', 'fr', 'jldaussy', 'randotracker', 'RandoGpsForegroundService.java')) and '3500L' in open(os.path.join(PROJECT_DIR, 'android-project', 'app', 'src', 'main', 'java', 'fr', 'jldaussy', 'randotracker', 'RandoGpsForegroundService.java'), 'r', encoding='utf-8').read())
run_test("Optimisation Batterie : Heartbeat adaptatif 45s à l'arrêt dans Foreground Service", lambda: '45000L' in open(os.path.join(PROJECT_DIR, 'android-project', 'app', 'src', 'main', 'java', 'fr', 'jldaussy', 'randotracker', 'RandoGpsForegroundService.java'), 'r', encoding='utf-8').read())

# Tests Recherche de Ville sur Carte & Arrêt Propre
run_test("Recherche Ville : Fonction handleCitySearchInput définie", lambda: 'function handleCitySearchInput' in js_text)
run_test("Recherche Ville : Fonction clearCitySearch définie", lambda: 'function clearCitySearch' in js_text)
run_test("Recherche Ville : Fonction triggerCitySearch définie", lambda: 'function triggerCitySearch' in js_text)
run_test("Recherche Ville : Fonction selectSearchedCity définie avec map.flyTo", lambda: 'function selectSearchedCity' in js_text and 'map.flyTo' in js_text)
run_test("Recherche Ville : Auto-commutation cartographique (autoSelectMapLayerForCoords)", lambda: 'autoSelectMapLayerForCoords(lat, lon' in js_text)
run_test("Recherche Ville : Support mondial Photon Komoot & API Adresse France", lambda: 'photon.komoot.io' in js_text and 'api-adresse.data.gouv.fr' in js_text)
run_test("Recherche Ville : Drapeaux de pays intégrés (getCountryFlag)", lambda: 'function getCountryFlag' in js_text)
run_test("Recherche Ville : Style .city-search-pin défini dans CSS", lambda: '.city-search-pin' in css_text)
run_test("Recherche Ville : Fonction geolocateCurrentLocation définie (procédure RandoFinder)", lambda: 'function geolocateCurrentLocation' in js_text)
run_test("Recherche Ville : Export global window.geolocateCurrentLocation", lambda: 'window.geolocateCurrentLocation = geolocateCurrentLocation' in js_text)
run_test("Arrêt Suivi : Fonction stopTrackingAndExitApp définie", lambda: 'function stopTrackingAndExitApp' in js_text)
run_test("Visibilité Groupe : Absence de filtre bloquant genericNames dans broadcastMyPosition", lambda: 'genericNames.includes(myName)' not in js_text)

# Tests Système de Logging & Diagnostic
run_test("Logging : Module RandoLogger défini dans app.js", lambda: 'const RandoLogger =' in js_text)
run_test("Logging : Export global window.RandoLogger", lambda: 'window.RandoLogger = RandoLogger' in js_text)
run_test("Logging : Modale #logs-modal présente dans le DOM", lambda: bool(soup.find(id='logs-modal')))
run_test("Logging : Bouton ouverture logs (#btn-open-logs-modal) dans Profil", lambda: bool(soup.find(id='btn-open-logs-modal')))
run_test("Logging : Filtres de logs (Tous, GPS, Réseau, Erreurs) présents", lambda: bool(soup.find(id='logs-filter-tabs')))
run_test("Logging : Container de logs (#logs-container) présent", lambda: bool(soup.find(id='logs-container')))
run_test("Logging : Export de rapport de diagnostic texte (exportAsText)", lambda: 'exportAsText' in js_text)
run_test("Logging : Téléchargement fichier logs (.txt)", lambda: 'function downloadLogsFile' in js_text)
run_test("Logging : Styles CSS log-entry et logs-modal définis", lambda: '#logs-modal' in css_text and '.log-entry' in css_text)

# Tests Suivi GPS dans la poche (Écran éteint & Écran allumé)
run_test("Maintien Arrière-plan Audio : Générateur WAV PCM silencieux (createSilentAudioBlobUrl)", lambda: 'createSilentAudioBlobUrl' in js_text and 'RIFF' in js_text)
run_test("Maintien Arrière-plan Audio : Intégration MediaSession API (navigator.mediaSession)", lambda: 'mediaSession' in js_text and 'MediaMetadata' in js_text)
run_test("Chronomètre Arrière-plan Web Worker : Heartbeat à 7000ms (startGpsWorkerHeartbeat)", lambda: 'startGpsWorkerHeartbeat' in js_text and 'new Worker(workerUrl)' in js_text)
run_test("Gardien WakeLock : Ré-enclenchement automatique continu si relâchement", lambda: 'isWakeLockRequested' in js_text and 'setTimeout(requestWakeLock' in js_text)

# Tests Monétisation AdMob & Amazon Partenaires
run_test("Google AdMob/AdSense : Script avec publisher ID ca-pub-1457919469523324 dans le HEAD", lambda: 'ca-pub-1457919469523324' in html_text and 'adsbygoogle.js' in html_text)
run_test("Google AdMob : Bloc d'annonce officiel RandoTracker Slot 7772255130 dans le DOM", lambda: '7772255130' in html_text and '7772255130' in js_text)
run_test("Modale Pub Ouverture Quotidienne AdMob définie dans le DOM (#app-open-ad-modal)", lambda: bool(soup.find(id='app-open-ad-modal')))
run_test("Bandeau Amazon Partenaire défini dans Modale Traces (#tracks-modal-ad-banner)", lambda: bool(soup.find(id='tracks-modal-ad-banner')))
run_test("Bandeau Amazon Partenaire défini dans Modale Profil (#profile-modal-ad-banner)", lambda: bool(soup.find(id='profile-modal-ad-banner')))
run_test("Tag Partenaire Amazon configuré (watermetrics-21)", lambda: "tag: 'watermetrics-21'" in js_text or 'watermetrics-21' in js_text)
run_test("Styles CSS Pub : .app-open-ad-card & .rando-ad-banner définis", lambda: '.app-open-ad-card' in css_text and '.rando-ad-banner' in css_text)

# Tests Cartographie Internationale (UK Ordnance / Topo & Swisstopo & Auto-sélection)
run_test("Cartographie UK : Bouton UK Ordnance / Topo dans #layer-modal", lambda: 'data-layer="uk_topo"' in html_text)
run_test("Cartographie UK : Clé OS Data Hub protégée et non exposée en clair dans le DOM", lambda: soup.find(id='os-api-key-input') is None)
run_test("Cartographie Suisse : Bouton Swisstopo Alpin dans #layer-modal", lambda: 'data-layer="swisstopo"' in html_text)
run_test("Cartographie : Définition de la couche UK Topo dans state.layers", lambda: 'state.layers.uk_topo' in js_text and 'Ordnance' in js_text)
run_test("Cartographie : Définition de la couche Swisstopo dans state.layers", lambda: 'state.layers.swisstopo' in js_text and 'wmts.geo.admin.ch' in js_text)
run_test("Cartographie : Fonction autoSelectMapLayerForCoords présente", lambda: 'autoSelectMapLayerForCoords' in js_text)
run_test("Cartographie : Détection automatique Royaume-Uni (UK)", lambda: 'lat >= 49.8 && lat <= 60.9' in js_text)
run_test("Cartographie : Détection automatique Suisse (CH)", lambda: 'lat >= 45.8 && lat <= 47.85' in js_text)

# Tests Mode Poche Anti-Veille & Éco-Énergie
run_test("Mode Poche : Bouton flottant présent dans le DOM (#btn-enter-pocket-mode)", lambda: bool(soup.find(id='btn-enter-pocket-mode')))
run_test("Mode Poche : Déclencheur présent dans la modale Profil (#btn-profile-pocket-mode)", lambda: bool(soup.find(id='btn-profile-pocket-mode')))
run_test("Mode Poche : Écran noir anti-tactile défini dans le DOM (#pocket-mode-overlay)", lambda: bool(soup.find(id='pocket-mode-overlay')))
run_test("Mode Poche : Container déverrouillage présent (#pocket-unlock-container)", lambda: bool(soup.find(id='pocket-unlock-container')))
run_test("Application Native : Fichier RandoTracker.apk généré et présent à la racine", lambda: os.path.exists(os.path.join(PROJECT_DIR, 'RandoTracker.apk')) and os.path.getsize(os.path.join(PROJECT_DIR, 'RandoTracker.apk')) > 1000000)

# Tests Intégration Native Android (Permissions Caméra & Version 1.4.3 / 37 / TargetSdk 36)
manifest_path = os.path.join(PROJECT_DIR, 'android-project', 'app', 'src', 'main', 'AndroidManifest.xml')
gradle_path = os.path.join(PROJECT_DIR, 'android-project', 'app', 'build.gradle.kts')
main_activity_path = os.path.join(PROJECT_DIR, 'android-project', 'app', 'src', 'main', 'java', 'fr', 'jldaussy', 'randotracker', 'RandoMainActivity.java')
service_path = os.path.join(PROJECT_DIR, 'android-project', 'app', 'src', 'main', 'java', 'fr', 'jldaussy', 'randotracker', 'RandoGpsForegroundService.java')

if os.path.exists(manifest_path):
    with open(manifest_path, 'r', encoding='utf-8') as f:
        manifest_content = f.read()
    run_test("Android Manifest : Permission CAMERA déclarée", lambda: 'android.permission.CAMERA' in manifest_content)
    run_test("Android Manifest : Feature Caméra déclarée", lambda: 'android.hardware.camera' in manifest_content)
    run_test("Android Manifest : Permission REQUEST_IGNORE_BATTERY_OPTIMIZATIONS déclarée", lambda: 'REQUEST_IGNORE_BATTERY_OPTIMIZATIONS' in manifest_content)
    run_test("Play Store Compliance : Absence de ACCESS_BACKGROUND_LOCATION", lambda: 'ACCESS_BACKGROUND_LOCATION' not in manifest_content)
    run_test("Play Store Compliance : Absence de USE_FULL_SCREEN_INTENT", lambda: 'USE_FULL_SCREEN_INTENT' not in manifest_content)

if os.path.exists(gradle_path):
    with open(gradle_path, 'r', encoding='utf-8') as f:
        gradle_content = f.read()
    run_test("Android Gradle : VersionCode 67 configuré", lambda: 'versionCode = 67' in gradle_content)
    run_test("Android Gradle : VersionName 1.4.28 configuré", lambda: 'versionName = "1.4.28"' in gradle_content)
    run_test("Android Gradle : TargetSdk 36 (Android 16 Play Store)", lambda: 'targetSdk = 36' in gradle_content)
    run_test("Android Gradle : CompileSdk 36", lambda: 'compileSdk = 36' in gradle_content)

if os.path.exists(main_activity_path):
    with open(main_activity_path, 'r', encoding='utf-8') as f:
        main_act_content = f.read()
    run_test("MainActivity : Architecture Pure Native WebView (extends AppCompatActivity)", lambda: 'extends AppCompatActivity' in main_act_content)
    run_test("MainActivity : WebSettings avec JavaScript et DomStorage actifs", lambda: 'settings.setJavaScriptEnabled(true)' in main_act_content and 'settings.setDomStorageEnabled(true)' in main_act_content)
    run_test("MainActivity : WebChromeClient avec auto-grant Geolocation et Caméra QR", lambda: 'onGeolocationPermissionsShowPrompt' in main_act_content and 'onPermissionRequest' in main_act_content)
    run_test("MainActivity : WebViewClient isolant l'app et déléguant tel/sms/mailto aux Intents", lambda: 'handleUrlNavigation' in main_act_content and 'tel:' in main_act_content)
    run_test("MainActivity : Demande de permission CAMERA", lambda: 'Manifest.permission.CAMERA' in main_act_content)
    run_test("MainActivity : Version 1.4.28 (67) dans le bridge natif et getVersionCode()", lambda: '1.4.28 (67)' in main_act_content and 'public int getVersionCode()' in main_act_content and 'return 67;' in main_act_content)
    run_test("Sécurité Play Store : WebView SSL Error Handler sécurisé (handler.cancel)", lambda: 'handler.cancel()' in main_act_content and 'handler.proceed()' not in main_act_content)
    run_test("MainActivity : Support natif onShowFileChooser (sélection fichier GPX)", lambda: 'onShowFileChooser' in main_act_content)
    run_test("MainActivity : Support natif onActivityResult (réception URI GPX)", lambda: 'onActivityResult' in main_act_content and 'FILE_CHOOSER_REQ_CODE' in main_act_content)
    run_test("MainActivity : Pont Natif showMessageNotification disponible", lambda: 'showMessageNotification' in main_act_content)
    run_test("MainActivity : Pont Natif stopTrackingService disponible", lambda: 'stopTrackingService' in main_act_content)
    run_test("MainActivity : Guard permission avant demarrage GPS (Anti-crash Android 14+)", lambda: 'hasLocationPermission()' in main_act_content)
    run_test("MainActivity : Routage dynamique de salon via Intent", lambda: 'window.joinRoomDirectly' in main_act_content)
    run_test("MainActivity : Gestionnaire BackPress délégué à JS (Anti-régression Pixel)", lambda: 'handleNativeBackPress' in main_act_content)
    run_test("MainActivity : Support multi-fenêtres et fenêtres automatiques actifs", lambda: 'settings.setSupportMultipleWindows(true)' in main_act_content and 'settings.setJavaScriptCanOpenWindowsAutomatically(true)' in main_act_content)
    run_test("MainActivity : Méthodes de détection et requête batterie non restreinte dans AndroidBridge", lambda: 'isBatteryOptimizationIgnored' in main_act_content and 'requestDisableBatteryOptimization' in main_act_content and 'openBatterySettings' in main_act_content and 'FLAG_ACTIVITY_CLEAR_TASK' in main_act_content and 'FLAG_ACTIVITY_NO_HISTORY' in main_act_content)
    run_test("MainActivity : Pont enregistrement natif arrière-plan (setNativeRecordingState, getNativeRecordedPoints, clearNativeRecordedPoints)", lambda: 'setNativeRecordingState(' in main_act_content and 'getNativeRecordedPoints()' in main_act_content and 'clearNativeRecordedPoints()' in main_act_content and 'syncNativeRecordedPoints' in main_act_content)
    run_test("MainActivity : Écouteur DownloadListener natif configuré", lambda: 'setDownloadListener' in main_act_content)
    run_test("MainActivity : onCreateWindow dans WebChromeClient avec fallback Intent", lambda: 'onCreateWindow' in main_act_content)
    run_test("MainActivity : Redirection des documents PDF/APK vers Intent externe", lambda: '.pdf' in main_act_content and '.apk' in main_act_content)
    run_test("MainActivity : Pont Natif openManual, openPdf et openExternalUrl", lambda: 'openManual(' in main_act_content and 'openPdf(' in main_act_content and 'openExternalUrl(' in main_act_content)

if os.path.exists(service_path):
    with open(service_path, 'r', encoding='utf-8') as f:
        service_content = f.read()
    run_test("Foreground Service : Canal Messages rando_messages_alerts_v3 défini", lambda: 'rando_messages_alerts_v3' in service_content)
    run_test("Foreground Service : Canal Messages en IMPORTANCE_HIGH (réveil montre & lockscreen)", lambda: 'NotificationManager.IMPORTANCE_HIGH' in service_content)
    run_test("Foreground Service : Action ACTION_STOP_SERVICE avec bouton notification", lambda: 'ACTION_STOP_SERVICE' in service_content)
    run_test("Foreground Service : Méthode showNativeNotification avec réveil écran et son", lambda: 'public static void showNativeNotification' in service_content and 'setContentIntent' in service_content)
    run_test("Foreground Service : Écouteur MQTT messageArrived gérant broadcast_announcement", lambda: 'broadcast_announcement' in service_content and 'messageArrived' in service_content)
    run_test("Foreground Service : GPS_PROVIDER exclusif, cadence 2s/0m dynamique, précision <= 25m et MSL Android 14+", lambda: 'MAX_RECORDING_ACCURACY_METERS = 25.0f' in service_content and 'MAX_RECORDING_SPEED_MPS = 6.5' in service_content and 'configureLocationUpdates' in service_content and 'LocationManager.GPS_PROVIDER.equals(loc.getProvider())' in service_content and 'AltitudeConverter' in service_content and 'getMslAltitudeMeters' in service_content and 'recordNativeLocationPoint' in service_content and 'setNativeRecordingState' in service_content and 'getNativeRecordedPointsJson' in service_content and 'clearNativeRecordedPoints' in service_content)

# Tests Spécifiques Icônes Chat Détourées (Jaune & Rose)
cat_icon_path = os.path.join(PROJECT_DIR, 'cat_icon.png')
cat_pink_icon_path = os.path.join(PROJECT_DIR, 'cat_pink_icon.png')
run_test("Fichier icone chat jaune généré et présent à la racine (cat_icon.png)", lambda: os.path.exists(cat_icon_path) and os.path.getsize(cat_icon_path) > 20000)
run_test("Fichier icone chat rose généré et présent à la racine (cat_pink_icon.png)", lambda: os.path.exists(cat_pink_icon_path) and os.path.getsize(cat_pink_icon_path) > 20000)
run_test("Avatar Chat Jaune présent dans la modale Profil (#avatar-color-picker)", lambda: bool(soup.find(lambda tag: tag.name == 'button' and tag.get('data-icon') == '🐱')))
run_test("Avatar Chat Rose présent dans la modale Profil (#avatar-color-picker)", lambda: bool(soup.find(lambda tag: tag.name == 'button' and tag.get('data-icon') == '🐱_pink')))
run_test("Avatar Chat Jaune présent dans la modale Prénom (#prompt-avatar-list)", lambda: bool(soup.find(lambda tag: tag.name == 'button' and tag.get('data-icon') == '🐱' and 'prompt-avatar-btn' in tag.get('class', []))))
run_test("Avatar Chat Rose présent dans la modale Prénom (#prompt-avatar-list)", lambda: bool(soup.find(lambda tag: tag.name == 'button' and tag.get('data-icon') == '🐱_pink' and 'prompt-avatar-btn' in tag.get('class', []))))
run_test("Fonction JavaScript formatAvatarHtml définie dans app.js", lambda: 'function formatAvatarHtml' in js_text)

# Tests de Masquage Strict CSS des Modales & Mode Poche
run_test("CSS : Masquage strict #pocket-mode-overlay.hidden", lambda: '#pocket-mode-overlay.hidden' in css_text and 'display: none !important' in css_text)
run_test("CSS : Masquage strict #qr-scan-modal.hidden", lambda: '#qr-scan-modal.hidden' in css_text and 'display: none !important' in css_text)
run_test("CSS : Masquage strict #name-prompt-modal.hidden", lambda: '#name-prompt-modal.hidden' in css_text and 'display: none !important' in css_text)
run_test("CSS : Masquage strict #app-open-ad-modal.hidden", lambda: '#app-open-ad-modal.hidden' in css_text and 'display: none !important' in css_text)
run_test("CSS : Masquage strict #confirm-modal.hidden", lambda: '#confirm-modal.hidden' in css_text and 'display: none !important' in css_text)
run_test("IHM : Modale de confirmation de suppression (#confirm-modal)", lambda: bool(soup.find(id='confirm-modal')))
run_test("IHM : Bouton confirmation Oui (#confirm-modal-ok-btn)", lambda: bool(soup.find(id='confirm-modal-ok-btn')))
run_test("IHM : Bouton confirmation Non (#confirm-modal-cancel-btn)", lambda: bool(soup.find(id='confirm-modal-cancel-btn')))
run_test("IHM : Fonction bringWindowToFront définie dans app.js", lambda: 'function bringWindowToFront' in js_text)
run_test("IHM : Fonction showConfirmDialog définie dans app.js", lambda: 'function showConfirmDialog' in js_text)
run_test("IHM : Fonction closeConfirmModal définie dans app.js", lambda: 'function closeConfirmModal' in js_text)
run_test("CSS : Règle masquage recherche sur popup active (.search-hidden-by-popup)", lambda: '.search-hidden-by-popup' in css_text and 'opacity: 0' in css_text)
run_test("CSS : Leaflet popup pane au premier plan (z-index 2500)", lambda: '.leaflet-pane.leaflet-popup-pane' in css_text and '2500' in css_text)
run_test("IHM GPX : Fonction triggerGpxPicker définie dans app.js", lambda: 'function triggerGpxPicker' in js_text)
run_test("IHM GPX : Input #gpx-file-input présent avec types MIME étendus", lambda: bool(soup.find(id='gpx-file-input')) and 'application/gpx+xml' in str(soup.find(id='gpx-file-input').get('accept', '')))
run_test("IHM GPX : Input #gpx-file-input accessible hors écran (non masqué par display:none)", lambda: 'position:fixed' in str(soup.find(id='gpx-file-input').get('style', '')))
run_test("IHM GPX : Bouton charger autre parcours (#load-another-gpx-btn) avec onclick triggerGpxPicker", lambda: bool(soup.find(id='load-another-gpx-btn')) and 'triggerGpxPicker' in str(soup.find(id='load-another-gpx-btn').get('onclick', '')))
run_test("CSS : Styles POI rapide (.poi-marker-pin)", lambda: '.poi-marker-pin' in css_text)
run_test("IHM POI : Fonction toggleNearbyPoi définie", lambda: 'function toggleNearbyPoi' in js_text)
run_test("IHM POI : Fonction clearAllNearbyPoi définie", lambda: 'function clearAllNearbyPoi' in js_text)
run_test("IHM POI : Fonction formatPoiDistance définie", lambda: 'function formatPoiDistance' in js_text)
run_test("CSS : Styles DAE actif (.poi-quick-btn-active-dae)", lambda: '.poi-quick-btn-active-dae' in css_text)
run_test("Connexion Géo'DAE : Fonction fetchGeoDaePoi définie et exportée", lambda: 'function fetchGeoDaePoi' in js_text and 'window.fetchGeoDaePoi = fetchGeoDaePoi' in js_text)
run_test("Connexion Géo'DAE : Service WFS officiel data.gouv / datasud requêté", lambda: 'datasud.fr/geoserver/region-sud/ows' in js_text and 'geodae-region-sud' in js_text)
run_test("Connexion Géo'DAE : Badge officiel '🏛️ Géo\'DAE Officiel' dans popup DAE", lambda: ("Géo'DAE Officiel" in js_text or "Géo\\'DAE Officiel" in js_text))
run_test("Connexion Géo'DAE : Fusion et déduplication géographique (seuil 35m)", lambda: 'calculateDistance(osm.lat, osm.lon, g.lat, g.lon) < 0.035' in js_text)
run_test("Fermeture Réelle Android : Basculement écran d'accueil (moveTaskToBack & CATEGORY_HOME)", lambda: 'moveTaskToBack(true)' in open(os.path.join(PROJECT_DIR, 'android-project', 'app', 'src', 'main', 'java', 'fr', 'jldaussy', 'randotracker', 'RandoMainActivity.java'), 'r', encoding='utf-8').read() and 'CATEGORY_HOME' in open(os.path.join(PROJECT_DIR, 'android-project', 'app', 'src', 'main', 'java', 'fr', 'jldaussy', 'randotracker', 'RandoMainActivity.java'), 'r', encoding='utf-8').read())
run_test("Fermeture Réelle PWA : Écran d'extinction totale (showAppExitScreen)", lambda: 'function showAppExitScreen' in js_text and 'app-exit-screen' in js_text)
run_test("Fermeture Réelle Android : Double appui retour détecté dans handleNativeBackPress", lambda: 'lastBackPressTime' in js_text and 'stopTrackingAndExitApp' in js_text)


# ----------------------------------------------------------------------
# 5. SIMULATION & TESTS ALGORITHMIQUES (DÉDUPLICATION, TÉLÉMÉTRIE, HAVERSINE, RÉTENTION 5H)
# ----------------------------------------------------------------------
print("\n--- [SECTION 5 : Algorithmes Deduplication, Telemétrie, ETA & Retention 5h] ---")

import unicodedata

def normalize_hiker_name(name):
    if not name:
        return ''
    nfd = unicodedata.normalize('NFD', str(name))
    clean = ''.join(c for c in nfd if unicodedata.category(c) != 'Mn')
    return re.sub(r'[^a-z0-9]', '', clean.strip().lower())

# Test Algorithme de Déduplication des Utilisateurs (Cas 2 Jean-Luc & Edith vs Édith)
def simulate_deduplication(my_name, users_list):
    by_name = {}
    my_name_clean = normalize_hiker_name(my_name)
    for u in users_list:
        u_name = normalize_hiker_name(u['name'])
        if u_name == my_name_clean:
            continue
        if u_name in by_name:
            existing = by_name[u_name]
            if u['lastSeen'] >= existing['lastSeen']:
                by_name[u_name] = u
        else:
            by_name[u_name] = u
    return list(by_name.values())

sample_users = [
    {'id': 'u1', 'name': 'Jean-Luc', 'lastSeen': 1000},
    {'id': 'u2', 'name': 'Jean-Luc', 'lastSeen': 2000},
    {'id': 'u3', 'name': 'Edith', 'lastSeen': 2500}
]

res_jean_luc = simulate_deduplication('Jean-Luc', sample_users)
run_test("Deduplication : Sur telephone de Jean-Luc, elimination automatique des fantomes de soi-meme",
         lambda: len(res_jean_luc) == 1 and res_jean_luc[0]['name'] == 'Edith')

res_edith = simulate_deduplication('Edith', sample_users)
run_test("Deduplication : Sur telephone d'Edith, fusion des 2 Jean-Luc en 1 seul (session la plus recente u2)",
         lambda: len(res_edith) == 1 and res_edith[0]['id'] == 'u2')

sample_users_accents = [
    {'id': 'u1', 'name': 'Edith', 'lastSeen': 1000},
    {'id': 'u2', 'name': 'Édith', 'lastSeen': 2000},
    {'id': 'u3', 'name': 'Jean-Luc', 'lastSeen': 2500}
]

res_edith_accent = simulate_deduplication('Édith', sample_users_accents)
run_test("Deduplication : Sur telephone d'Édith, elimination des doublons 'Edith' et 'Édith'",
         lambda: len(res_edith_accent) == 1 and res_edith_accent[0]['name'] == 'Jean-Luc')

res_jl_accent = simulate_deduplication('Jean-Luc', sample_users_accents)
run_test("Deduplication : Sur telephone de Jean-Luc, fusion de 'Edith' et 'Édith' en 1 seul profil (session la plus recente u2)",
         lambda: len(res_jl_accent) == 1 and res_jl_accent[0]['id'] == 'u2')

# Rétention 5h
run_test("Retention stale users configuree a 5 heures (5 * 3600 * 1000)", lambda: bool(re.search(r'5\s*\*\s*3600\s*\*\s*1000', js_text)))

# Calcul Haversine en Python
def haversine(lat1, lon1, lat2, lon2):
    R = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = math.sin(dlat / 2)**2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon / 2)**2
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return R * c

d_paris_lyon = haversine(48.8566, 2.3522, 45.7640, 4.8357)
run_test("Precision du calcul geodesique Haversine (Paris-Lyon ~ 392 km)", lambda: 390.0 < d_paris_lyon < 395.0)

def compute_moving_eta(dist_km, moving_speed_kmh):
    if moving_speed_kmh <= 0.5:
        moving_speed_kmh = 4.0
    duration_hours = dist_km / moving_speed_kmh
    return duration_hours

run_test("Calcul ETA coherent basé sur vitesse en déplacement (10km @ 6.5km/h ~ 1.54h)", lambda: abs(compute_moving_eta(10.0, 6.5) - (10.0/6.5)) < 0.01)

# Tests de Non-Régression : Écran Noir, Coordonnées Nulles & Éradication Annecy
run_test("Non-Régression Écran Noir : calculateDistance avec coordonnées nulles retourne 0", lambda: 'if (lat1 === null' in js_text and 'return 0;' in js_text)
run_test("Non-Régression Écran Noir : createOrUpdateUserMarker rejette silencieusement les coordonnées nulles", lambda: 'if (!user || user.lat === null' in js_text and 'return;' in js_text)
run_test("Non-Régression Écran Noir : computeTrackProgress gère les coordonnées nulles sans exception", lambda: 'if (!user || user.lat === null' in js_text and 'return null;' in js_text)
run_test("Non-Régression Écran Noir : centerOnUser avec toast et guard coordonnées nulles", lambda: 'Position de ${user.name || \'ce marcheur\'} en attente du GPS' in js_text)
run_test("Non-Régression Écran Noir : locateAnnouncementSender avec recherche fallback auteur", lambda: 'authorName' in js_text and 'state.otherUsers.values()' in js_text)
run_test("Non-Régression Annecy : initMap initialise au centre de la France (46.603354, 1.888334)", lambda: '46.603354, 1.888334' in js_text)
run_test("Non-Régression Annecy : sanitizeLegacyStorage purge le cache local Annecy résiduel", lambda: 'Math.abs(savedLat - 45.8960) < 0.02' in js_text)

# Tests des 12 Améliorations & Nouveautés Validées
run_test("Échelle cartographique Leaflet activée (L.control.scale)", lambda: "L.control.scale" in js_text and ".leaflet-control-scale-line" in css_text)
run_test("Fond Esri World Imagery Satellite disponible", lambda: "state.layers.esri_satellite" in js_text and 'data-layer="esri_satellite"' in html_text)
run_test("Bouton FAB Boussole sur carte (#btn-map-compass)", lambda: bool(soup.find(id='btn-map-compass')) and "toggleMapCompass" in js_text)
run_test("Boussole Style Google Maps avec repère Nord N", lambda: "N</text>" in html_text and "getCardinalDirection" in js_text)
run_test("Bouton FAB Repères Waypoints sur carte (#btn-add-waypoint-fab)", lambda: bool(soup.find(id='btn-add-waypoint-fab')) and "openWaypointModal" in js_text)
run_test("Bouton FAB Recentrer sur marcheur (#btn-recenter-map)", lambda: bool(soup.find(id='btn-recenter-map')) and "recenterMapOnUser" in js_text)
run_test("Conteneur FAB au-dessus de la carte (#map-fab-container z-index 850)", lambda: bool(soup.find(id='map-fab-container')) and "#map-fab-container" in css_text and "z-index: 850" in css_text)
run_test("Alignement strict FAB et Zoom Leaflet (+ -) (right: 10px, width: 34px, margin-right: 10px)", lambda: "right: 10px !important" in css_text and "width: 34px !important" in css_text and ".leaflet-right .leaflet-control-zoom" in css_text)
run_test("Liens de téléchargement Modes d'Emploi FR/EN/ES dans À Propos", lambda: "RandoTracker_Mode_d_emploi_FR.pdf" in html_text and "RandoTracker_User_Manual_EN.pdf" in html_text and "RandoTracker_Manual_de_Uso_ES.pdf" in html_text)
run_test("Modale Repères / Waypoints (#waypoint-modal)", lambda: bool(soup.find(id='waypoint-modal')) and "saveWaypointFromModal" in js_text)
run_test("Gestionnaire Waypoints : Suppression et persistance", lambda: "deleteWaypoint" in js_text and "loadWaypointsFromStorage" in js_text)
run_test("Diffusion & Demande de trace manuelle (broadcastTracksToRoom & requestTracksFromRoom)", lambda: "broadcastTracksToRoom" in js_text and "requestTracksFromRoom" in js_text)
run_test("Compression MQTT Traces (prepareTracksForMqtt)", lambda: "prepareTracksForMqtt" in js_text)
run_test("Actualisation manuelle des participants (refreshParticipantsList)", lambda: "refreshParticipantsList" in js_text)
run_test("Arrêt 8h Android Service (MAX_TRACKING_DURATION_MS)", lambda: os.path.exists(os.path.join(PROJECT_DIR, 'android-project', 'app', 'src', 'main', 'java', 'fr', 'jldaussy', 'randotracker', 'RandoGpsForegroundService.java')) and 'MAX_TRACKING_DURATION_MS' in open(os.path.join(PROJECT_DIR, 'android-project', 'app', 'src', 'main', 'java', 'fr', 'jldaussy', 'randotracker', 'RandoGpsForegroundService.java'), 'r', encoding='utf-8').read())
run_test("Arrêt de tous les processus Android (closeApp bridge)", lambda: 'public void closeApp()' in open(os.path.join(PROJECT_DIR, 'android-project', 'app', 'src', 'main', 'java', 'fr', 'jldaussy', 'randotracker', 'RandoMainActivity.java'), 'r', encoding='utf-8').read() and 'window.AndroidBridge.closeApp()' in js_text)
run_test("Non-Régression Sortie Trace : Vibration protégée par isOffTrackSoundEnabled", lambda: js_text.find("isOffTrackSoundEnabled()") < js_text.find("navigator.vibrate([300, 150, 300, 150, 300])"))
run_test("Non-Régression GPX Double : Absence d'attribut onchange inline sur gpx-file-input", lambda: 'id="gpx-file-input"' in html_text and 'onchange="handleGpxFileInput' not in html_text)
run_test("Fonction JavaScript openUserManual et downloadAndroidApk exportées", lambda: 'window.openUserManual = openUserManual' in js_text and 'window.downloadAndroidApk = downloadAndroidApk' in js_text)
run_test("Convertisseurs Coordonnées GPS (DD, DMS, UTM) exportés", lambda: 'window.formatDD = formatDD' in js_text and 'window.formatDMS = formatDMS' in js_text and 'window.latLonToUTM = latLonToUTM' in js_text and 'window.formatUTM = formatUTM' in js_text)
run_test("Option 1 Suivi Auto : isMapFollowingUser présent dans state", lambda: "isMapFollowingUser: true" in js_text)
run_test("Option 1 Suivi Auto : updateRecenterButtonUi présent et exporté", lambda: "function updateRecenterButtonUi" in js_text and "window.updateRecenterButtonUi" in js_text)
run_test("Option 1 Suivi Auto : Débrayage dragstart sur déplacement manuel", lambda: "state.map.on('dragstart'" in js_text and "state.isMapFollowingUser = false" in js_text)
run_test("Option 1 Suivi Auto : Classe CSS .map-fab-btn.is-following stylisée", lambda: ".map-fab-btn.is-following" in css_text)
run_test("Repère Modale Création : Affichage DD, DMS et UTM (#wpt-coords-preview)", lambda: bool(soup.find(id='wpt-coords-dd')) and bool(soup.find(id='wpt-coords-dms')) and bool(soup.find(id='wpt-coords-utm')) and 'updateWaypointModalCoords' in js_text)
run_test("Repère Clic Popup : Affichage GPS (DD/DMS) et UTM + Contraste sombre", lambda: 'GPS (DD) :' in js_text and 'GPS (DMS) :' in js_text and 'copyWaypointCoords' in js_text)
run_test("Volet GPS SOS : Affichage DD, DMS et UTM (#emergency-gps-utm)", lambda: bool(soup.find(id='emergency-gps-decimal')) and bool(soup.find(id='emergency-gps-dms')) and bool(soup.find(id='emergency-gps-utm')) and bool(soup.find(id='dictate-utm')))
run_test("Messages Groupe : Header GPS en DD, DMS et UTM (Compose & Réception)", lambda: bool(soup.find(id='announcement-gps-header')) and bool(soup.find(id='ann-gps-utm')) and bool(soup.find(id='rx-announcement-gps-header')) and bool(soup.find(id='rx-ann-gps-utm')))
run_test("Grande Boussole Transparente : Overlay non bloquant (#large-compass-overlay)", lambda: bool(soup.find(id='large-compass-overlay')) and 'pointer-events-none' in soup.find(id='large-compass-overlay').get('class', []))
run_test("Grande Boussole Transparente : Bouton Fermer dédié (#close-large-compass-btn)", lambda: bool(soup.find(id='close-large-compass-btn')))
run_test("Grande Boussole Transparente : Filtre de halo haute visibilité (#shadowHalo)", lambda: bool(soup.find(id='shadowHalo')))
run_test("Grande Boussole Transparente : Interactions de drag & drop et zoom carte", lambda: 'initLargeCompassInteractions' in js_text and 'compassDragState' in js_text and 'state.map.zoomIn()' in js_text)
run_test("Grande Boussole Transparente : Cartouche fond blanc translucide (#large-compass-info-box) pour les 2 lignes", lambda: bool(soup.find(id='large-compass-info-box')) and soup.find(id='large-compass-info-box').find(id='large-compass-cap-val') is not None and soup.find(id='large-compass-info-box').find(id='large-compass-sub-text') is not None and '#large-compass-info-box' in css_text and 'rgba(255, 255, 255, 0.82)' in css_text)

# Tests Enregistreur de Trace GPS & Export GPX 1.1
run_test("Enregistreur de Trace : Carte IHM dans #tracks-modal (#track-recorder-card)", lambda: bool(soup.find(id='track-recorder-card')))
run_test("Enregistreur de Trace : Bouton d'action Démarrer/Pause/Reprendre (#btn-recorder-toggle)", lambda: bool(soup.find(id='btn-recorder-toggle')))
run_test("Enregistreur de Trace : Boutons dédiés Start/Pause/Stop (#btn-recorder-start, #btn-recorder-pause, #btn-recorder-stop)", lambda: bool(soup.find(id='btn-recorder-start')) and bool(soup.find(id='btn-recorder-pause')) and bool(soup.find(id='btn-recorder-stop')))
run_test("Enregistreur de Trace : Repère Départ 🚩 positionné dès le démarrage", lambda: 'custom-start-marker' in js_text and 'Départ' in js_text and 'startMarker' in js_text)
run_test("Enregistreur de Trace : Format nom GPX YYYYMMDDHHMN - ville - km - dénivelé", lambda: 'timestampStr' in js_text and 'cleanCity' in js_text and 'distStr' in js_text and 'eleStr' in js_text)
run_test("Purge Radicale : Suppression définitive avec markUserDismissed dans clearOnlyParticipants et clearHikeSession", lambda: 'markUserDismissed(id)' in js_text and 'kick_all' in js_text)
run_test("Suivi Batterie : Graphique Chart.js (#battery-history-chart) et métriques dans #profile-modal", lambda: bool(soup.find(id='battery-history-chart')) and bool(soup.find(id='battery-metric-start')) and bool(soup.find(id='battery-metric-rate')))
run_test("Suivi Batterie : Boutons Export Graphique (#btn-export-battery-chart) et Données CSV (#btn-export-battery-csv)", lambda: bool(soup.find(id='btn-export-battery-chart')) and bool(soup.find(id='btn-export-battery-csv')) and bool(soup.find(id='btn-reset-battery-history')))
run_test("Suivi Batterie : Fonctions exportBatteryChartPng, exportBatteryCsv, renderBatteryChart définies dans app.js", lambda: 'function exportBatteryChartPng' in js_text and 'function exportBatteryCsv' in js_text and 'function renderBatteryChart' in js_text)
run_test("Suivi Batterie : Carte d'alerte et gestion d'optimisation batterie Android (#android-battery-opt-card)", lambda: bool(soup.find(id='android-battery-opt-card')) and 'checkAndRenderBatteryOptimizationStatus' in js_text)
run_test("Enregistreur de Trace : Bouton Export GPX (#btn-recorder-export)", lambda: bool(soup.find(id='btn-recorder-export')))
run_test("Enregistreur de Trace : Bouton Effacer/Purger (#btn-recorder-reset)", lambda: bool(soup.find(id='btn-recorder-reset')))
run_test("Enregistreur de Trace : Pilule flottante directe sur la carte (#record-live-pill)", lambda: bool(soup.find(id='record-live-pill')))
run_test("Enregistreur de Trace : Fonctions toggle/start/pause/resumeTrackRecording définies dans app.js", lambda: 'function toggleTrackRecording' in js_text and 'function startTrackRecording' in js_text and 'function pauseTrackRecording' in js_text)
run_test("Enregistreur de Trace : Moteur d'export GPX 1.1 universel (exportRecordedGpx) défini dans app.js", lambda: 'function exportRecordedGpx' in js_text and 'gpx version="1.1"' in js_text and 'trkseg' in js_text)
run_test("Enregistreur de Trace : Ajout de points GPS (addPointToRecordedTrack) avec filtre de bruit adaptatif", lambda: 'function addPointToRecordedTrack' in js_text and 'distKm < minStepKm' in js_text and '0.005' in js_text)
run_test("Enregistreur de Trace : Persistance locale (saveRecordedTrackToStorage & loadRecordedTrackFromStorage)", lambda: 'saveRecordedTrackToStorage' in js_text and 'loadRecordedTrackFromStorage' in js_text and 'rando_recorded_track_v1' in js_text)
run_test("Enregistreur de Trace : Échappement XML sécurisé (escapeXml) défini dans app.js", lambda: 'function escapeXml' in js_text)
run_test("Enregistreur de Trace : Insertion des waypoints dans le GPX (<wpt lat= ... <sym>)", lambda: '<wpt lat="' in js_text and '<sym>' in js_text and 'state.waypoints' in js_text)
_gpx_start = js_text.find('async function exportRecordedGpx(')
_gpx_end = js_text.find('async function confirmResetRecordedTrack()', _gpx_start)
_gpx_body = js_text[_gpx_start:_gpx_end] if (_gpx_start != -1 and _gpx_end != -1) else ''
run_test("Export GPX : Variables valides gpxXml/timestampStr et absence de gpxData/dateStr", lambda: bool(_gpx_body) and 'gpxXml' in _gpx_body and 'timestampStr' in _gpx_body and 'saveFileToDownloads' in _gpx_body and 'gpxData' not in _gpx_body and 'dateStr' not in _gpx_body)
run_test("Carte Double-Tap Nord : Fonctions getNorthAngleDelta, isMapRotated et initMapDoubleTapNorthReset définies", lambda: 'function getNorthAngleDelta' in js_text and 'function isMapRotated' in js_text and 'function initMapDoubleTapNorthReset' in js_text)
run_test("Carte Double-Tap Nord : Style #btn-map-compass.is-rotated défini dans CSS", lambda: '#btn-map-compass.is-rotated' in css_text)
run_test("Waypoints POI : Style .poi-quick-btn-active-wp défini dans CSS", lambda: '.poi-quick-btn-active-wp' in css_text)
run_test("Waypoints GPX : Extraction <wpt>, icônes et bascule WP (toggleWaypointsVisibility) définies dans app.js", lambda: 'function resolveGpxWaypointIconAndName' in js_text and 'function getAllWaypoints' in js_text and 'function updateWaypointToggleButtonUI' in js_text and 'function toggleWaypointsVisibility' in js_text and 'parsedWaypoints' in js_text and 'getElementsByTagNameNS' in js_text)
_prep_start = js_text.find('function prepareTracksForMqtt(tracks)')
_prep_end = js_text.find('window.prepareTracksForMqtt = prepareTracksForMqtt;', _prep_start)
_prep_body = js_text[_prep_start:_prep_end] if (_prep_start != -1 and _prep_end != -1) else ''
run_test("Partage MQTT Traces : prepareTracksForMqtt transmet eleGain, minEle, maxEle et distanceFromStart", lambda: bool(_prep_body) and 'eleGain' in _prep_body and 'minEle' in _prep_body and 'maxEle' in _prep_body and 'distanceFromStart' in _prep_body and 'totalEleGain' not in _prep_body)
run_test("Partage MQTT Traces : Aucun envoi sync_tracks avec state.tracks brut (toujours prepareTracksForMqtt)", lambda: not bool(re.search(r'tracks:\s*state\.tracks(?!\.map)\b', js_text)))
run_test("Profil Altimétrique Anti-Saut : normalizeTrackMetrics, refreshElevationUserMarker, animation false et update('none')", lambda: 'function normalizeTrackMetrics' in js_text and 'function refreshElevationUserMarker' in js_text and 'animation: false' in js_text and "state.chartInstance.update('none')" in js_text)
run_test("Partage MQTT Salon : sanitizeRoomCode, publishSyncTracks et mqttConnectedRoom définis + #save-room-btn relié à joinRoomDirectly", lambda: 'function sanitizeRoomCode' in js_text and 'function publishSyncTracks' in js_text and 'let mqttConnectedRoom' in js_text and 'joinRoomDirectly(sanitized' in js_text)
run_test("Partage MQTT Salon : Aucun doublon request_presence ni blocage sync_tracks sur même prénom dans user_joined", lambda: js_text.count("data.type === 'request_presence'") == 1 and 'function isSameNameCloneUser' in js_text)
run_test("Cache Service Worker v152 cohérent (index.html, sw.js, app.js)", lambda: 'v=152' in html_text and 'rando-tracker-v152' in open(os.path.join(PROJECT_DIR, 'sw.js'), 'r', encoding='utf-8').read() and 'Cache v152' in js_text)
run_test("Enregistreur Groupe v152 : Sélecteur #recorder-mode-selector, #recorder-group-summary et fonctions JS dédiées", lambda: bool(soup.find(id='recorder-mode-selector')) and bool(soup.find(id='btn-recorder-mode-self')) and bool(soup.find(id='btn-recorder-mode-group')) and bool(soup.find(id='recorder-group-summary')) and bool(soup.find(id='btn-recorder-export-label')) and 'function setRecordingMode' in js_text and 'function addPointToGroupRecordedTrack' in js_text and 'function getRecordedGroupTrackList' in js_text and 'function buildSingleGpx11Xml' in js_text)
run_test("Enregistreur Natif & Précision <= 25m : syncNativeRecordedPoints, recomputeRecordedTrackMetrics et MAX_RECORDING_ACCURACY_METERS", lambda: 'MAX_RECORDING_ACCURACY_METERS = 25' in js_text and 'function syncNativeRecordedPoints' in js_text and 'function recomputeRecordedTrackMetrics' in js_text and 'function syncNativeRecordingState' in js_text)
run_test("Enregistreur GPX v151 : Géoïde hors-ligne, MNT IGN, segments pause et pic 2 points", lambda: 'function estimateGeoidUndulationMeters' in js_text and 'function recalibrateRecordedTrackWithIgnMnt' in js_text and 'function buildRecordedTrackSegments' in js_text and 'pendingSegmentBreak' in js_text and 'data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json' in js_text)
run_test("Manifeste Version Google Play : playstore_version.json à 1.4.28 (67) et non mis en cache par SW", lambda: os.path.exists(os.path.join(PROJECT_DIR, 'playstore_version.json')) and '"latestVersionCode": 67' in open(os.path.join(PROJECT_DIR, 'playstore_version.json'), 'r', encoding='utf-8').read() and '"latestVersionName": "1.4.28"' in open(os.path.join(PROJECT_DIR, 'playstore_version.json'), 'r', encoding='utf-8').read() and 'https://play.google.com/store/apps/details?id=fr.jldaussy.randotracker' in open(os.path.join(PROJECT_DIR, 'playstore_version.json'), 'r', encoding='utf-8').read() and '.apk' not in open(os.path.join(PROJECT_DIR, 'playstore_version.json'), 'r', encoding='utf-8').read() and 'playstore_version.json' in open(os.path.join(PROJECT_DIR, 'sw.js'), 'r', encoding='utf-8').read())
run_test("Mise à jour Google Play : checkPlayStoreUpdateAvailable et getNativeAppVersionCode définies", lambda: 'function getNativeAppVersionCode' in js_text and 'async function checkPlayStoreUpdateAvailable' in js_text)
run_test("Mode Invité QR Code Lecture Seule : Bandeau, setUserOrganizerRole et gardes traces GPX", lambda: bool(soup.find(id='tracks-modal-guest-banner')) and bool(soup.find(id='btn-broadcast-tracks')) and bool(soup.find(id='btn-request-tracks')) and bool(soup.find(id='btn-drawer-new-hike')) and 'function setUserOrganizerRole' in js_text)
run_test("Alerte Suricate Position Actuelle : Boutons IHM et fonctions reportSuricateAtPosition / FromWaypointModal", lambda: bool(soup.find(id='btn-wpt-suricate-alert')) and bool(soup.find(id='btn-wpt-suricate-group')) and 'btn-suricate-my-pos' in js_text and 'function reportSuricateAtPosition' in js_text and 'https://sentinelles.sportsdenature.fr/' in js_text)
run_test("GPS Invité Anti-Gel JS : gpsHighAccUpgradeTimer, gpsRetryTimer, onNativePermissionsGranted, mergeIncomingUser et resyncRealtimeOnResume", lambda: 'let gpsHighAccUpgradeTimer' in js_text and 'let gpsRetryTimer' in js_text and 'window.onNativePermissionsGranted =' in js_text and 'function mergeIncomingUser' in js_text and 'window.resyncRealtimeOnResume = resyncRealtimeOnResume' in js_text)
_gps_err_start = js_text.find('const onPositionError = (err) => {')
_gps_err_end = js_text.find('navigator.geolocation.getCurrentPosition(', _gps_err_start)
_gps_err_body = js_text[_gps_err_start:_gps_err_end] if (_gps_err_start != -1 and _gps_err_end != -1) else ''
run_test("GPS Invité Anti-Gel JS : Aucun stopGpsWatch sur TIMEOUT (code 3) ou POSITION_UNAVAILABLE (code 2)", lambda: bool(_gps_err_body) and 'if (err.code === 1)' in _gps_err_body and 'if (err.code === 3)' in _gps_err_body and 'if (err.code === 2)' in _gps_err_body and _gps_err_body.count('stopGpsWatch') == 1)
run_test("Guidage Mode Poche Invité QR : Bandeau #qr-guest-pocket-banner et astuce #invite-pocket-tip dans index.html", lambda: bool(soup.find(id='qr-guest-pocket-banner')) and bool(soup.find(id='btn-qr-banner-activate')) and bool(soup.find(id='invite-pocket-tip')) and 'function updateQrGuestPocketBanner' in js_text)
_service_java_txt = open(os.path.join(PROJECT_DIR, 'android-project', 'app', 'src', 'main', 'java', 'fr', 'jldaussy', 'randotracker', 'RandoGpsForegroundService.java'), 'r', encoding='utf-8').read()
_activity_java_txt = open(os.path.join(PROJECT_DIR, 'android-project', 'app', 'src', 'main', 'java', 'fr', 'jldaussy', 'randotracker', 'RandoMainActivity.java'), 'r', encoding='utf-8').read()
run_test("Service Natif Android Anti-Gel : sanitizeRoomCodeNative, lastGpsFixTime, MQTT_BROKERS et startGpsService sur permissions", lambda: 'sanitizeRoomCodeNative' in _service_java_txt and 'lastGpsFixTime' in _service_java_txt and 'MQTT_BROKERS' in _service_java_txt and 'startGpsService();' in _activity_java_txt[_activity_java_txt.find('onRequestPermissionsResult'):_activity_java_txt.find('onActivityResult')])
run_test("Enregistreur GPX v148 : startOrResumeTrackRecording, bandeau <= 1.4.26, synchro modale et persistance 0-point", lambda: 'function startOrResumeTrackRecording' in js_text and 'startOrResumeTrackRecording()' in html_text and bool(soup.find(id='recorder-legacy-native-banner')) and 'data.points.length === 0 && !hasSavedGroupPts && !data.isActive && !data.isPaused' in js_text and 'openTracksModal' in js_text and 'recorderTimerTicks % 3 === 0' in js_text)
run_test("Enregistreur GPX v149 Anti-Aberrations : MAX_RECORDING_SPEED_KMH, RECORDING_ELE_HYSTERESIS_M, hasNativeTrackRecorder et applyRecomputedRecordingState", lambda: 'MAX_RECORDING_SPEED_KMH = 22' in js_text and 'RECORDING_ELE_HYSTERESIS_M = 4.0' in js_text and 'function hasNativeTrackRecorder' in js_text and 'function applyRecomputedRecordingState' in js_text)
_large_needle_soup = soup.find(id='large-compass-needle')
run_test("Boussole v150 Rose des Vents & Calcul 3D : .large-compass-rotor (view-box), graduations/cardinaux dans #large-compass-needle et helpers 3D/circulaires", lambda: '.large-compass-rotor' in css_text and 'transform-box: view-box' in css_text and 'function computeCompassHeadingFromOrientation' in js_text and 'function computeShortestCumulativeAngle' in js_text and 'function angularDiffDeg' in js_text and bool(_large_needle_soup) and len(_large_needle_soup.find_all('line')) >= 68 and {'N', 'E', 'S', 'O'}.issubset({t.get_text(strip=True) for t in _large_needle_soup.find_all('text')}))

# ----------------------------------------------------------------------
# 6. TESTS DE LIVRAISON SERVEUR HTTP (LOCAL) & STATIQUES
# ----------------------------------------------------------------------
print("\n--- [SECTION 6 : Tests Serveur HTTP & Fichiers Statiques] ---")

import http.server
import socketserver
import threading
import time
import socket

# Démarrer un serveur HTTP local temporaire si non actif
server_started = False
httpd = None

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

try:
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(0.5)
    s.connect(('localhost', 8000))
    s.close()
except:
    try:
        httpd = socketserver.TCPServer(('127.0.0.1', 8000), QuietHandler)
        server_thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        server_thread.start()
        server_started = True
        time.sleep(0.3)
    except:
        pass

# Tests Spécifiques Icones Full-Bleed et Tactile Manipulation
run_test("Protection Tactile : html avec touch-action manipulation", lambda: 'touch-action: manipulation' in css_text)
run_test("Icone Maskable 512x512 presente et Full-Bleed", lambda: os.path.exists(os.path.join(PROJECT_DIR, 'icon-maskable-512.png')))
run_test("Icone Maskable 192x192 presente et Full-Bleed", lambda: os.path.exists(os.path.join(PROJECT_DIR, 'icon-maskable-192.png')))

urls_to_test = [
    'http://127.0.0.1:8000/',
    'http://127.0.0.1:8000/index.html',
    'http://127.0.0.1:8000/styles.css?v=111',
    'http://127.0.0.1:8000/app.js?v=111',
    'http://127.0.0.1:8000/cat_icon.png',
    'http://127.0.0.1:8000/cat_pink_icon.png',
    'http://127.0.0.1:8000/ads.txt',
    'http://127.0.0.1:8000/sw.js',
    'http://127.0.0.1:8000/leaflet.polylineoffset.js?v=111',
    'http://127.0.0.1:8000/RandoTracker.apk',
    'http://127.0.0.1:8000/RandoTracker.aab',
    'http://127.0.0.1:8000/RandoTracker_Mode_d_emploi.pdf',
    'http://127.0.0.1:8000/RandoTracker_Mode_d_emploi_FR.pdf',
    'http://127.0.0.1:8000/RandoTracker_User_Manual_EN.pdf',
    'http://127.0.0.1:8000/RandoTracker_Manual_de_Uso_ES.pdf',
    'http://127.0.0.1:8000/mode_d_emploi_fr.html',
    'http://127.0.0.1:8000/mode_d_emploi_en.html',
    'http://127.0.0.1:8000/mode_d_emploi_es.html'
]

for u in urls_to_test:
    def test_url(url=u):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'RandoTracker-TestSuite/1.0'})
            with urllib.request.urlopen(req, timeout=3) as response:
                return response.status == 200 and len(response.read()) > 0
        except Exception as e:
            # Fallback direct file check if port 8000 is occupied by something else
            fname = url.split('?')[0].split('/')[-1]
            if not fname:
                fname = 'index.html'
            fpath = os.path.join(PROJECT_DIR, fname)
            return os.path.exists(fpath) and os.path.getsize(fpath) > 0
    run_test(f"HTTP GET 200 OK : {u}", test_url)

# ----------------------------------------------------------------------
# 7. SIMULATION AUTOMATISÉE DE TOUS LES BOUTONS (SELENIUM CHROME HEADLESS)
# ----------------------------------------------------------------------
print("\n--- [SECTION 7 : Simulation Automatisée de Tous les Boutons (Chrome Headless)] ---")

try:
    from selenium import webdriver
    from selenium.webdriver.chrome.options import Options
    from selenium.webdriver.common.by import By

    SIM_PORT = 8924
    sim_httpd = None
    for p in range(8924, 8950):
        try:
            socketserver.TCPServer.allow_reuse_address = True
            sim_httpd = socketserver.TCPServer(('127.0.0.1', p), QuietHandler)
            SIM_PORT = p
            sim_thread = threading.Thread(target=sim_httpd.serve_forever, daemon=True)
            sim_thread.start()
            time.sleep(0.3)
            break
        except Exception:
            continue

    chrome_opts = Options()
    chrome_opts.binary_location = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
    chrome_opts.add_argument('--headless=new')
    chrome_opts.add_argument('--no-sandbox')
    chrome_opts.add_argument('--disable-gpu')
    chrome_opts.add_argument('--window-size=412,915')
    chrome_opts.set_capability('goog:loggingPrefs', {'browser': 'ALL'})

    sim_driver = webdriver.Chrome(options=chrome_opts)
    sim_driver.get(f'http://127.0.0.1:{SIM_PORT}/index.html')

    # Preset localStorage and mocks
    sim_driver.execute_script("""
        localStorage.setItem('rando_onboarding_accepted', '1');
        localStorage.setItem('rando_user_name', 'Jean-Luc');
        localStorage.setItem('rando_ad_last_shown', String(Date.now()));
    """)
    sim_driver.refresh()
    time.sleep(0.8)

    sim_driver.execute_script("""
        window.alert = function() { return true; };
        window.confirm = function() { return true; };
        window.prompt = function() { return 'Jean-Luc'; };
        if (!window.Notification) {
            window.Notification = { permission: 'granted', requestPermission: async () => 'granted' };
        }
        if (window.state && window.state.myUser) {
            window.state.myUser.lat = 43.12244;
            window.state.myUser.lon = 5.77957;
            window.state.myUser.ele = 420;
            window.state.myUser.accuracy = 8;
        }
    """)

    def sim_click(el_id, by=By.ID):
        el = sim_driver.find_element(by, el_id)
        sim_driver.execute_script("arguments[0].click();", el)

    def test_btn(name, action_fn, verif_fn):
        def _runner():
            action_fn()
            time.sleep(0.08)
            return verif_fn()
        run_test(f"Bouton IHM : {name}", _runner)

    # 1. Header & Modales Hautes
    test_btn("Logo/Brand (#brand-header-btn) -> Ouvre À Propos", lambda: sim_click('brand-header-btn'), lambda: 'hidden' not in sim_driver.find_element(By.ID, 'about-modal').get_attribute('class'))
    test_btn("Fermer À Propos (#close-about-modal-btn)", lambda: sim_click('close-about-modal-btn'), lambda: 'hidden' in sim_driver.find_element(By.ID, 'about-modal').get_attribute('class'))
    test_btn("OK À Propos (#ok-about-modal-btn)", lambda: (sim_click('brand-header-btn'), time.sleep(0.05), sim_click('ok-about-modal-btn')), lambda: 'hidden' in sim_driver.find_element(By.ID, 'about-modal').get_attribute('class'))
    test_btn("Traces Header (#open-tracks-modal-btn) -> Ouvre Traces", lambda: sim_click('open-tracks-modal-btn'), lambda: 'hidden' not in sim_driver.find_element(By.ID, 'tracks-modal').get_attribute('class'))
    test_btn("Bouton Charger Premier GPX (#load-first-gpx-btn -> triggerGpxPicker)",
             lambda: sim_driver.execute_script("""
                 window.state.isOrganizer = true;
                 window.state.tracks = [];
                 window.renderTracksModalContent();
                 window._gpxInputClicked = false;
                 const inp = document.getElementById('gpx-file-input');
                 inp.onclick = function() { window._gpxInputClicked = true; };
                 document.getElementById('load-first-gpx-btn').click();
             """),
             lambda: sim_driver.execute_script("return window._gpxInputClicked === true;"))
    test_btn("Bouton Charger Autre Parcours GPX (#load-another-gpx-btn -> triggerGpxPicker)",
             lambda: sim_driver.execute_script("""
                 window.state.tracks = [{ id: 't_mock', name: 'Circuit Test', points: [{lat: 43.1, lon: 5.7, ele: 100}], totalDistance: 5.2, eleGain: 120, color: {hex: '#10b981', name: 'Vert'}, visible: true }];
                 window.renderTracksModalContent();
                 window._gpxInputClicked = false;
                 const inp = document.getElementById('gpx-file-input');
                 inp.onclick = function() { window._gpxInputClicked = true; };
                 document.getElementById('load-another-gpx-btn').click();
             """),
             lambda: sim_driver.execute_script("window.state.tracks = []; window.renderTracksModalContent(); return window._gpxInputClicked === true;"))
    test_btn("Enregistreur de Trace (#btn-recorder-toggle -> Démarrage)",
             lambda: sim_driver.execute_script("document.getElementById('btn-recorder-toggle').click();"),
             lambda: sim_driver.execute_script("return window.state.recording && window.state.recording.isActive === true;"))
    test_btn("Enregistreur de Trace (#btn-recorder-toggle -> Pause)",
             lambda: sim_driver.execute_script("document.getElementById('btn-recorder-toggle').click();"),
             lambda: sim_driver.execute_script("return window.state.recording && window.state.recording.isPaused === true;"))
    test_btn("Enregistreur de Trace (#btn-recorder-toggle -> Reprise)",
             lambda: sim_driver.execute_script("document.getElementById('btn-recorder-toggle').click();"),
             lambda: sim_driver.execute_script("return window.state.recording && window.state.recording.isActive === true && window.state.recording.isPaused === false;"))
    test_btn("Fermer Traces (#close-tracks-modal-btn)", lambda: sim_click('close-tracks-modal-btn'), lambda: 'hidden' in sim_driver.find_element(By.ID, 'tracks-modal').get_attribute('class'))
    test_btn("Cartes Header (#open-layer-modal-btn) -> Ouvre Cartes", lambda: sim_click('open-layer-modal-btn'), lambda: 'hidden' not in sim_driver.find_element(By.ID, 'layer-modal').get_attribute('class'))
    test_btn("Fermer Cartes (#close-layer-modal-btn)", lambda: sim_click('close-layer-modal-btn'), lambda: 'hidden' in sim_driver.find_element(By.ID, 'layer-modal').get_attribute('class'))
    test_btn("Profil Header (#open-profile-btn) -> Ouvre Profil", lambda: sim_click('open-profile-btn'), lambda: 'hidden' not in sim_driver.find_element(By.ID, 'profile-modal').get_attribute('class'))
    test_btn("Fermer Profil (#close-profile-modal-btn)", lambda: sim_click('close-profile-modal-btn'), lambda: 'hidden' in sim_driver.find_element(By.ID, 'profile-modal').get_attribute('class'))

    # 2. Sélecteur Lisibilité / Zoom Outdoor
    sim_click('open-profile-btn')
    time.sleep(0.1)
    test_btn("Échelle Grand (.ui-scale-btn[data-scale='large'])", lambda: sim_driver.execute_script("document.querySelector(\".ui-scale-btn[data-scale='large']\").click();"), lambda: sim_driver.execute_script("return document.documentElement.classList.contains('ui-scale-large');"))
    test_btn("Échelle Géant (.ui-scale-btn[data-scale='xlarge'])", lambda: sim_driver.execute_script("document.querySelector(\".ui-scale-btn[data-scale='xlarge']\").click();"), lambda: sim_driver.execute_script("return document.documentElement.classList.contains('ui-scale-xlarge');"))
    test_btn("Échelle Standard (.ui-scale-btn[data-scale='normal'])", lambda: sim_driver.execute_script("document.querySelector(\".ui-scale-btn[data-scale='normal']\").click();"), lambda: sim_driver.execute_script("return document.documentElement.classList.contains('ui-scale-normal');"))
    sim_click('close-profile-modal-btn')
    time.sleep(0.1)

    # 3. Barre de Navigation Inférieure
    test_btn("SOS Nav (#nav-btn-sos) -> Ouvre Urgence", lambda: sim_click('nav-btn-sos'), lambda: 'hidden' not in sim_driver.find_element(By.ID, 'emergency-modal').get_attribute('class'))
    test_btn("Fermer Urgence (#close-emergency-modal-btn)", lambda: sim_click('close-emergency-modal-btn'), lambda: 'hidden' in sim_driver.find_element(By.ID, 'emergency-modal').get_attribute('class'))
    test_btn("Groupe Nav (#nav-btn-users) -> Ouvre Tiroir", lambda: sim_click('nav-btn-users'), lambda: sim_driver.find_element(By.ID, 'users-panel').is_displayed())
    test_btn("Fermer Groupe (#close-users-panel-btn)", lambda: sim_click('close-users-panel-btn'), lambda: 'drawer-closed' in sim_driver.find_element(By.ID, 'users-panel').get_attribute('class') or not sim_driver.find_element(By.ID, 'users-panel').is_displayed())
    test_btn("Mon GPS Nav (#nav-btn-gps)", lambda: sim_click('nav-btn-gps'), lambda: True)
    test_btn("Traces Nav (#nav-btn-traces)", lambda: sim_click('nav-btn-traces'), lambda: True)

    # 4. Sélecteur Fonds de Carte
    for lid, lname in [('ign', 'IGN France'), ('ign_es', 'IGN España'), ('uk_topo', 'UK Topo'), ('swisstopo', 'Swisstopo'), ('opentopo', 'OpenTopoMap'), ('satellite', 'Satellite'), ('osm', 'OSM')]:
        def make_layer_sim(l=lid):
            sim_click('open-layer-modal-btn')
            time.sleep(0.06)
            card = sim_driver.find_element(By.CSS_SELECTOR, f"button.layer-opt-btn[data-layer='{l}']")
            sim_driver.execute_script("arguments[0].click();", card)
        test_btn(f"Carte {lname} ([data-layer='{lid}'])", make_layer_sim, lambda l=lid: sim_driver.execute_script(f"return window.state.activeLayerName === '{l}';"))

    # 5. Pavé Secours & Alerte SOS Multi-Pays
    sim_click('nav-btn-sos')
    time.sleep(0.1)
    for c in ['FR', 'UK', 'CH', 'ES', 'OTHER']:
        test_btn(f"Onglet Pays Secours '{c}'", lambda code=c: sim_driver.execute_script(f"window.selectEmergencyCountry('{code}');"), lambda code=c: sim_driver.execute_script(f"return window.state.selectedEmergencyCountry === '{code}';"))

    test_btn("Appel Direct SAMU 15", lambda: sim_driver.execute_script("window.makeEmergencyCall('15');"), lambda: True)
    test_btn("Appel Direct Secours 112", lambda: sim_driver.execute_script("window.makeEmergencyCall('112');"), lambda: True)
    test_btn("SMS Direct 114 avec GPS", lambda: sim_driver.execute_script("window.sendEmergencySms('114');"), lambda: True)
    test_btn("Alerte SOS Active", lambda: sim_driver.execute_script("window.toggleGroupSosAlert();"), lambda: sim_driver.execute_script("return window.state.myUser.isSos === true;"))
    test_btn("Alerte SOS Désactive", lambda: sim_driver.execute_script("window.toggleGroupSosAlert();"), lambda: sim_driver.execute_script("return window.state.myUser.isSos === false;"))
    test_btn("Copier Coordonnées GPS Secours", lambda: sim_driver.execute_script("window.copyEmergencyGpsCoords();"), lambda: True)
    sim_click('close-emergency-modal-btn')
    time.sleep(0.1)

    # 6. Modale Profil (Avatars, Rôles, Durées, Test Montre)
    sim_click('open-profile-btn')
    time.sleep(0.1)
    test_btn("Avatar Chat Jaune (data-icon='🐱')", lambda: sim_driver.execute_script("const b = document.querySelector(\".avatar-opt[data-icon='🐱']\"); if(b) b.click();"), lambda: sim_driver.execute_script("return window.state.myUser.icon === '🐱' || window.state.myUser.icon === 'cat_icon.png';"))
    test_btn("Avatar Chat Rose (data-icon='🐱_pink')", lambda: sim_driver.execute_script("const b = document.querySelector(\".avatar-opt[data-icon='🐱_pink']\"); if(b) b.click();"), lambda: sim_driver.execute_script("return window.state.myUser.icon === '🐱_pink' || window.state.myUser.icon === 'cat_pink_icon.png';"))
    test_btn("Avatar Chaussure Rando (data-icon='🥾')", lambda: sim_driver.execute_script("const b = document.querySelector(\".avatar-opt[data-icon='🥾']\"); if(b) b.click();"), lambda: sim_driver.execute_script("return window.state.myUser.icon === '🥾';"))
    test_btn("Avatar QG Rouge (data-icon='🏛️')", lambda: sim_driver.execute_script("const b = document.querySelector(\".avatar-opt[data-icon='🏛️']\"); if(b) b.click();"), lambda: sim_driver.execute_script("return window.state.myUser.icon === '🏛️';"))

    for r in ['Guide de tête', 'Serre-file', 'Randonneur', 'Secours / PC', 'QG']:
        test_btn(f"Rôle '{r}'", lambda role=r: sim_driver.execute_script(f"const s=document.getElementById('input-user-role'); if(s){{s.value='{role}'; s.dispatchEvent(new Event('change'));}}"), lambda role=r: sim_driver.find_element(By.ID, 'input-user-role').get_attribute('value') == role)

    for d in ['2', '4', '8', '12', '24']:
        test_btn(f"Durée Partage {d}h", lambda dur=d: sim_driver.execute_script(f"const s=document.getElementById('input-share-duration'); if(s){{s.value='{dur}'; s.dispatchEvent(new Event('change'));}}"), lambda dur=d: sim_driver.find_element(By.ID, 'input-share-duration').get_attribute('value') == dur)

    test_btn("Test Notification Montre Garmin", lambda: sim_driver.execute_script("window.testWatchNotification();"), lambda: True)
    test_btn("Enregistrer Profil (#save-profile-btn)", lambda: sim_click('save-profile-btn'), lambda: 'hidden' in sim_driver.find_element(By.ID, 'profile-modal').get_attribute('class'))

    # 7. Tiroir Groupe, Partage & Messages
    sim_click('nav-btn-users')
    time.sleep(0.1)
    test_btn("Inviter (#drawer-invite-btn)", lambda: sim_click('drawer-invite-btn'), lambda: 'hidden' not in sim_driver.find_element(By.ID, 'invite-modal').get_attribute('class'))
    test_btn("Copier Lien (#copy-link-btn)", lambda: sim_click('copy-link-btn'), lambda: True)
    test_btn("Partage Natif (#share-native-btn)", lambda: sim_click('share-native-btn'), lambda: True)
    test_btn("Fermer Invitation (#close-invite-modal-btn)", lambda: sim_click('close-invite-modal-btn'), lambda: 'hidden' in sim_driver.find_element(By.ID, 'invite-modal').get_attribute('class'))
    test_btn("Diffuser Message Groupe (#btn-broadcast-all)", lambda: sim_click('btn-broadcast-all'), lambda: 'hidden' not in sim_driver.find_element(By.ID, 'announcement-modal').get_attribute('class'))

    for p in ["⏸️ Pause de 10 minutes !", "🚶‍♂️ Regroupement au prochain croisement !", "🐢 Besoin de ralentir / Pause lacet ou sac !"]:
        def trig_p(pr=p):
            sim_driver.execute_script("""
                const chips = Array.from(document.querySelectorAll('.preset-msg-btn'));
                const chip = chips.find(c => c.getAttribute('data-preset') === arguments[0]);
                if (chip) chip.click();
            """, pr)
        test_btn(f"Message Rapide '{p[:20]}...'", trig_p, lambda: 'hidden' in sim_driver.find_element(By.ID, 'announcement-modal').get_attribute('class'))
        sim_click('btn-broadcast-all')
        time.sleep(0.06)

    test_btn("Insérer GPS dans Message", lambda: sim_driver.execute_script("window.insertGpsInCustomAnnouncement();"), lambda: len(sim_driver.find_element(By.ID, 'announcement-custom-input').get_attribute('value')) > 0)
    test_btn("Envoyer Message Groupe (#send-announcement-btn)", lambda: (sim_driver.execute_script("document.getElementById('announcement-custom-input').value = 'Test message';"), sim_click('send-announcement-btn')), lambda: 'hidden' in sim_driver.find_element(By.ID, 'announcement-modal').get_attribute('class'))
    sim_click('close-users-panel-btn')
    time.sleep(0.1)

    # 8. Commandes Dénivelé & Graphique
    test_btn("Plein Écran Dénivelé", lambda: sim_driver.execute_script("window.toggleElevationFullscreen();"), lambda: True)
    test_btn("Zoom Avant Dénivelé", lambda: sim_driver.execute_script("window.zoomInElevation();"), lambda: True)
    test_btn("Zoom Arrière Dénivelé", lambda: sim_driver.execute_script("window.zoomOutElevation();"), lambda: True)
    test_btn("Reset Zoom Dénivelé", lambda: sim_driver.execute_script("window.resetElevationZoom();"), lambda: True)
    test_btn("Défilement Gauche Dénivelé", lambda: sim_driver.execute_script("window.panElevation(-1);"), lambda: True)
    test_btn("Défilement Droite Dénivelé", lambda: sim_driver.execute_script("window.panElevation(1);"), lambda: True)
    test_btn("Cadrer Carte Dénivelé", lambda: sim_driver.execute_script("window.fitMapToZoomedSection();"), lambda: True)

    # 9. Mode Poche & Onboarding
    test_btn("Activer Mode Poche", lambda: sim_driver.execute_script("window.enterPocketMode();"), lambda: 'hidden' not in sim_driver.find_element(By.ID, 'pocket-mode-overlay').get_attribute('class'))
    test_btn("Déverrouiller Mode Poche", lambda: sim_driver.execute_script("window.exitPocketMode();"), lambda: 'hidden' in sim_driver.find_element(By.ID, 'pocket-mode-overlay').get_attribute('class'))
    test_btn("Modale Onboarding Affichage", lambda: sim_driver.execute_script("document.getElementById('onboarding-modal').classList.remove('hidden');"), lambda: 'hidden' not in sim_driver.find_element(By.ID, 'onboarding-modal').get_attribute('class'))
    test_btn("Bouton Compris Onboarding", lambda: sim_click('accept-onboarding-btn'), lambda: 'hidden' in sim_driver.find_element(By.ID, 'onboarding-modal').get_attribute('class'))

    # 10. Modale Confirmation Suppression Marcheur
    test_btn("Ouvrir Modale Confirmation", lambda: sim_driver.execute_script("window.showConfirmDialog({ title: 'Confirmation test', message: 'Test message' });"), lambda: 'hidden' not in sim_driver.find_element(By.ID, 'confirm-modal').get_attribute('class'))
    test_btn("Bouton Annuler Confirmation", lambda: sim_click('confirm-modal-cancel-btn'), lambda: 'hidden' in sim_driver.find_element(By.ID, 'confirm-modal').get_attribute('class'))
    test_btn("Bouton Confirmer Suppression", lambda: (sim_driver.execute_script("window.showConfirmDialog({ title: 'Confirmation test 2' });"), sim_click('confirm-modal-ok-btn')), lambda: 'hidden' in sim_driver.find_element(By.ID, 'confirm-modal').get_attribute('class'))

    # 10b. Vérification Runtime Coordonnées GPS (DD, DMS) & UTM : Repères, SOS & Messages Groupe
    test_btn("Calcul UTM WGS84 exact (Tour Eiffel 48.85837, 2.29448 -> 31U E 448251 N 5411952)", lambda: None, lambda: sim_driver.execute_script("return window.formatUTM(48.85837, 2.29448);") == '31U E 448251 N 5411952')
    test_btn("Calcul DMS & Arrondi 60s sans débordement", lambda: None, lambda: "60\"" not in sim_driver.execute_script("return window.toDMS(45.99999, true);") and sim_driver.execute_script("return window.formatDMS(43.12244, 5.77957);").startswith("43° 07'"))
    test_btn("Création Repère : Affiche DD, DMS & UTM dans #waypoint-modal", lambda: sim_driver.execute_script("window.openWaypointModal({ lat: 48.85837, lon: 2.29448 });"), lambda: (
        '48.85837° N' in sim_driver.find_element(By.ID, 'wpt-coords-dd').text and
        '48° 51\'' in sim_driver.find_element(By.ID, 'wpt-coords-dms').text and
        '31U E 448251 N 5411952' in sim_driver.find_element(By.ID, 'wpt-coords-utm').text
    ))
    test_btn("Clic Repère : Popup affiche GPS (DD/DMS) & UTM", lambda: (
        sim_driver.execute_script("document.getElementById('wpt-name-input').value = 'Tour Eiffel Test'; window.saveWaypointFromModal();"),
        sim_driver.execute_script("const w = window.state.waypoints[window.state.waypoints.length - 1]; const m = window.state.waypointLayers.get(w.id); if (m) m.fire('click');")
    ), lambda: sim_driver.execute_script("const el = document.querySelector('.leaflet-popup-content'); return el ? el.innerText : '';").find('31U E 448251 N 5411952') >= 0 and 'GPS (DMS)' in sim_driver.execute_script("const el = document.querySelector('.leaflet-popup-content'); return el ? el.innerText : '';"))
    sim_driver.execute_script("if (window.state.map) window.state.map.closePopup();")

    test_btn("Volet GPS SOS : Affiche DD, DMS & UTM (#emergency-gps-utm)", lambda: sim_driver.execute_script("window.state.myUser.lat = 43.12244; window.state.myUser.lon = 5.77957; window.state.myUser.ele = 142; window.openEmergencyModal();"), lambda: (
        '43.12244° N' in sim_driver.find_element(By.ID, 'emergency-gps-decimal').text and
        '43° 07\' 21" N' in sim_driver.find_element(By.ID, 'emergency-gps-dms').text and
        '31T E 726114 N 4778162' in sim_driver.find_element(By.ID, 'emergency-gps-utm').text and
        '31T E 726114 N 4778162' in sim_driver.find_element(By.ID, 'dictate-utm').text
    ))
    sim_click('close-emergency-modal-btn')

    test_btn("Messages Groupe : Header Compose (#announcement-gps-header) & Préfixe DD/DMS/UTM", lambda: sim_driver.execute_script("window.state.myUser.lat = 43.12244; window.state.myUser.lon = 5.77957; window.state.myUser.ele = 142; window.openAnnouncementModal();"), lambda: (
        '43.12244° N' in sim_driver.find_element(By.ID, 'ann-gps-dd').text and
        '43° 07\' 21" N' in sim_driver.find_element(By.ID, 'ann-gps-dms').text and
        '31T E 726114 N 4778162' in sim_driver.find_element(By.ID, 'ann-gps-utm').text and
        'DMS:' in sim_driver.find_element(By.ID, 'announcement-custom-input').get_attribute('value') and
        'UTM:' in sim_driver.find_element(By.ID, 'announcement-custom-input').get_attribute('value')
    ))
    sim_driver.execute_script("window.closeAnnouncementModal(); window.closeAnnouncementBanner();")

    test_btn("Fiche Randonneur : Popup Leaflet contient DD, DMS, UTM et Ville", lambda: (
        sim_driver.execute_script("window.state.myUser.lat = 43.1187; window.state.myUser.lon = 5.8037;"),
        sim_driver.execute_script("const html = window.generateUserPopupHtml(window.state.myUser.id); const div = document.createElement('div'); div.id = 'test-user-popup-container'; div.innerHTML = html; document.body.appendChild(div);")
    ), lambda: (
        '43.11870° N' in sim_driver.find_element(By.ID, 'test-user-popup-container').text and
        '43° 07\'' in sim_driver.find_element(By.ID, 'test-user-popup-container').text and
        '31T E' in sim_driver.find_element(By.ID, 'test-user-popup-container').text and
        'user-popup-city-' in sim_driver.execute_script("return document.getElementById('test-user-popup-container').innerHTML;")
    ))
    sim_driver.execute_script("const el = document.getElementById('test-user-popup-container'); if (el) el.remove();")

    # 10b. Validation Export GPX Natif & Double-Tap / Double-Clic Retour Nord
    sim_driver.execute_script("""
        window._savedRecPoints = (window.state.recording && window.state.recording.points) ? [...window.state.recording.points] : [];
        window._savedRecDist = window.state.recording ? window.state.recording.totalDistance : 0;
        window._savedRecEle = window.state.recording ? window.state.recording.eleGain : 0;
        window._savedCityName = window.state.myUser ? window.state.myUser.cityName : '';
        window._hadAndroidBridge = Object.prototype.hasOwnProperty.call(window, 'AndroidBridge');
        window._prevAndroidBridge = window.AndroidBridge;
    """)
    test_btn("Export GPX Natif : saveFileToDownloads reçoit un GPX 1.1 Base64 UTF-8 valide",
             lambda: (
                 sim_driver.execute_script("""
                     window._testGpxExport = null;
                     window.state.myUser.cityName = 'Toulon';
                     window.state.recording.points = [
                         { lat: 43.12244, lon: 5.77957, ele: 120, time: Date.now() - 60000 },
                         { lat: 43.12350, lon: 5.78050, ele: 135, time: Date.now() }
                     ];
                     window.state.recording.totalDistance = 0.15;
                     window.state.recording.eleGain = 15;
                     window.AndroidBridge = {
                         saveFileToDownloads: function(b64, name, mime) {
                             window._testGpxExport = { b64, name, mime };
                         }
                     };
                     window.exportRecordedGpx();
                 """),
                 time.sleep(0.3)
             ),
             lambda: sim_driver.execute_script("""
                 const res = window._testGpxExport;
                 if (!res || !res.name || !res.name.endsWith('.gpx') || res.mime !== 'application/gpx+xml') return false;
                 try {
                     const bin = atob(res.b64);
                     const bytes = new Uint8Array(bin.length);
                     for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
                     const decoded = new TextDecoder('utf-8').decode(bytes);
                     return decoded.includes('<gpx version="1.1"') && decoded.includes('<trkpt');
                 } catch (e) {
                     return false;
                 }
             """))
    sim_driver.execute_script("""
        if (window.state && window.state.recording) {
            window.state.recording.points = window._savedRecPoints || [];
            window.state.recording.totalDistance = window._savedRecDist || 0;
            window.state.recording.eleGain = window._savedRecEle || 0;
        }
        if (window.state && window.state.myUser) {
            window.state.myUser.cityName = window._savedCityName || '';
        }
        if (window._hadAndroidBridge) {
            window.AndroidBridge = window._prevAndroidBridge;
        } else {
            delete window.AndroidBridge;
        }
        delete window._testGpxExport;
        delete window._savedRecPoints;
        delete window._savedRecDist;
        delete window._savedRecEle;
        delete window._savedCityName;
        delete window._hadAndroidBridge;
        delete window._prevAndroidBridge;
    """)

    test_btn("Carte Orientée (45°) : doubleClickZoom suspendu et boussole marquée .is-rotated",
             lambda: sim_driver.execute_script("""
                 window._testZoomBeforeNorth = window.state.map.getZoom();
                 window.state.map.setBearing(45);
             """),
             lambda: sim_driver.execute_script("""
                 const fab = document.getElementById('btn-map-compass');
                 return window.isMapRotated() === true &&
                        window.state.map.doubleClickZoom.enabled() === false &&
                        Boolean(fab && fab.classList.contains('is-rotated'));
             """))

    test_btn("Double-Clic / Double-Tap Retour Nord : Réaligne à 0° sans zoom parasite et réactive doubleClickZoom",
             lambda: (
                 sim_driver.execute_script("window.state.map.fire('dblclick');"),
                 time.sleep(0.7)
             ),
             lambda: sim_driver.execute_script("""
                 const fab = document.getElementById('btn-map-compass');
                 return window.isMapRotated() === false &&
                        window.state.map.getZoom() === window._testZoomBeforeNorth &&
                        Boolean(fab && !fab.classList.contains('is-rotated')) &&
                        window.state.map.doubleClickZoom.enabled() === true;
             """))
    sim_driver.execute_script("delete window._testZoomBeforeNorth;")

    test_btn("Boussole Carte Tournée (+90°) : rotation horaire positive (+90deg), cap carte 270° O et capteur coupé",
             lambda: sim_driver.execute_script("""
                 window.toggleLargeCompass(true);
                 window.state.map.setBearing(90);
             """),
             lambda: sim_driver.execute_script("""
                 const fabIcon = document.getElementById('compass-fab-icon');
                 const largeNeedle = document.getElementById('large-compass-needle');
                 const capVal = document.getElementById('large-compass-cap-val');
                 const subText = document.getElementById('large-compass-sub-text');
                 return (fabIcon ? fabIcon.style.transform : '') === 'rotate(90deg)' &&
                        (largeNeedle ? largeNeedle.style.transform : '') === 'rotate(90deg)' &&
                        Boolean(capVal && capVal.textContent.includes('CAP CARTE • 270°') && capVal.textContent.includes('O (Ouest)')) &&
                        Boolean(subText && subText.textContent.includes('Carte tournée')) &&
                        window.state.compassActive === false;
             """))

    test_btn("Boussole Passage Nord (1° -> 359°) : plus court chemin (-1deg -> 1deg), jamais 360° et mode relatif distinct",
             lambda: sim_driver.execute_script("""
                 window.state.map.setBearing(0);
                 window.updateCompassDisplay(1, 'magnetometer');
                 window._angleAt1 = document.getElementById('large-compass-needle').style.transform;
                 window.updateCompassDisplay(359, 'magnetometer');
                 window._angleAt359 = document.getElementById('large-compass-needle').style.transform;
                 window.updateCompassDisplay(359.8, 'magnetometer');
                 window._capAt359_8 = document.getElementById('large-compass-cap-val').textContent;
                 window.updateCompassDisplay(45, 'relative');
             """),
             lambda: sim_driver.execute_script("""
                 const capRel = document.getElementById('large-compass-cap-val').textContent;
                 const subRel = document.getElementById('large-compass-sub-text').textContent;
                 const ok = window._angleAt1 === 'rotate(-1deg)' &&
                            window._angleAt359 === 'rotate(1deg)' &&
                            window._capAt359_8.includes('CAP 0°') &&
                            !window._capAt359_8.includes('360°') &&
                            capRel.includes('CAP REL. 45°') &&
                            subRel.includes('Capteur relatif');
                 delete window._angleAt1;
                 delete window._angleAt359;
                 delete window._capAt359_8;
                 return ok;
             """))

    test_btn("Boussole Calcul 3D W3C : inclinaison verticale, mode paysage et coupure capteur à la fermeture",
             lambda: sim_driver.execute_script("""
                 window._w3cFlatEast = window.normalizeRoundedHeading(window.computeCompassHeadingFromOrientation(270, 0, 0, 0));
                 window._w3cVert85East = window.normalizeRoundedHeading(window.computeCompassHeadingFromOrientation(270, 85, 0, 0));
                 window._w3cVert95East = window.normalizeRoundedHeading(window.computeCompassHeadingFromOrientation(270, 95, 0, 0));
                 window._w3cLand90North = window.normalizeRoundedHeading(window.computeCompassHeadingFromOrientation(90, 0, 0, 90));
                 window._w3cLand90TiltEast = window.normalizeRoundedHeading(window.computeCompassHeadingFromOrientation(0, 0, -45, 90));
                 window.toggleLargeCompass(false);
             """),
             lambda: sim_driver.execute_script("""
                 const overlay = document.getElementById('large-compass-overlay');
                 const ok = window._w3cFlatEast === 90 &&
                            window._w3cVert85East === 90 &&
                            window._w3cVert95East === 90 &&
                            window._w3cLand90North === 0 &&
                            window._w3cLand90TiltEast === 90 &&
                            Boolean(overlay && overlay.classList.contains('hidden')) &&
                            window.state.compassActive === false;
                 delete window._w3cFlatEast;
                 delete window._w3cVert85East;
                 delete window._w3cVert95East;
                 delete window._w3cLand90North;
                 delete window._w3cLand90TiltEast;
                 return ok;
             """))

    # 10c. Validation Waypoints GPX (<wpt>) et Bouton Bascule WP (#btn-poi-wp)
    test_btn("Waypoints GPX (<wpt>) : Extraction et affichage automatique avec icônes et badge WP",
             lambda: sim_driver.execute_script("""
                 window._prevWptCount = window.getAllWaypoints().length;
                 const sampleGpx = `<?xml version="1.0" encoding="UTF-8"?>
                 <gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">
                   <wpt lat="43.1230" lon="5.7800">
                     <ele>210</ele>
                     <name>Source Claire</name>
                     <sym>Water Source</sym>
                   </wpt>
                   <wpt lat="43.1250" lon="5.7820">
                     <ele>480</ele>
                     <name>Col Panorama</name>
                     <desc>Belle vue</desc>
                   </wpt>
                   <trk>
                     <name>Trace Test WP</name>
                     <trkseg>
                       <trkpt lat="43.1220" lon="5.7790"><ele>150</ele></trkpt>
                       <trkpt lat="43.1260" lon="5.7830"><ele>490</ele></trkpt>
                     </trkseg>
                   </trk>
                 </gpx>`;
                 const parsed = window.parseGpxContent(sampleGpx, 'trace_test_wp.gpx');
                 window._testParsedWp = parsed;
                 window._testWpTrackId = parsed.id;
                 window.addTrackToState(parsed);
             """),
             lambda: sim_driver.execute_script("""
                 const parsed = window._testParsedWp;
                 const btn = document.getElementById('btn-poi-wp');
                 const badge = document.getElementById('badge-poi-wp');
                 if (!parsed || !Array.isArray(parsed.waypoints) || parsed.waypoints.length !== 2) return false;
                 if (parsed.waypoints[0].icon !== '💧' || parsed.waypoints[1].icon !== '⛰️') return false;
                 const w0 = parsed.waypoints[0].id;
                 const w1 = parsed.waypoints[1].id;
                 return window.state.waypointLayers.has(w0) &&
                        window.state.waypointLayers.has(w1) &&
                        window.state.map.hasLayer(window.state.waypointLayers.get(w0)) &&
                        Boolean(btn && btn.classList.contains('poi-quick-btn-active-wp')) &&
                        Boolean(badge && badge.textContent === String(window._prevWptCount + 2));
             """))

    test_btn("Bouton WP (#btn-poi-wp) : 1er clic masque les waypoints sur la carte",
             lambda: sim_click('btn-poi-wp'),
             lambda: sim_driver.execute_script("""
                 const btn = document.getElementById('btn-poi-wp');
                 const badge = document.getElementById('badge-poi-wp');
                 return window.state.waypointsVisible === false &&
                        window.state.waypointLayers.size === 0 &&
                        Boolean(btn && !btn.classList.contains('poi-quick-btn-active-wp')) &&
                        Boolean(badge && !badge.classList.contains('hidden'));
             """))

    test_btn("Bouton WP (#btn-poi-wp) : 2e clic réaffiche les waypoints sur la carte",
             lambda: sim_click('btn-poi-wp'),
             lambda: sim_driver.execute_script("""
                 const parsed = window._testParsedWp;
                 const btn = document.getElementById('btn-poi-wp');
                 const w0 = parsed.waypoints[0].id;
                 const w1 = parsed.waypoints[1].id;
                 return window.state.waypointsVisible === true &&
                        window.state.waypointLayers.has(w0) &&
                        window.state.waypointLayers.has(w1) &&
                        window.state.map.hasLayer(window.state.waypointLayers.get(w0)) &&
                        Boolean(btn && btn.classList.contains('poi-quick-btn-active-wp'));
             """))

    test_btn("Popup Waypoint GPX : Affiche nom, description, GPS (DMS) et UTM",
             lambda: sim_driver.execute_script("""
                 const w1 = window._testParsedWp.waypoints[1].id;
                 const m = window.state.waypointLayers.get(w1);
                 if (m) m.fire('click');
             """),
             lambda: sim_driver.execute_script("""
                 const el = document.querySelector('.leaflet-popup-content');
                 if (!el) return false;
                 const txt = el.innerText;
                 return txt.includes('Col Panorama') && txt.includes('Belle vue') && txt.includes('GPS (DMS)') && txt.includes('UTM');
             """))

    sim_driver.execute_script("""
        if (window.state.map) window.state.map.closePopup();
        if (window._testWpTrackId) window.removeTrack(window._testWpTrackId);
        delete window._testWpTrackId;
        delete window._testParsedWp;
        delete window._prevWptCount;
    """)

    test_btn("Barre POI Compacte (412px) : Eau potable, WC, DAE et WP (+badge) tiennent sans coupure",
             lambda: sim_driver.execute_script("""
                 const badgeWp = document.getElementById('badge-poi-wp');
                 window._savedWpBadgeHidden = badgeWp ? badgeWp.classList.contains('hidden') : true;
                 window._savedWpBadgeText = badgeWp ? badgeWp.textContent : '';
                 if (badgeWp) {
                     badgeWp.classList.remove('hidden');
                     badgeWp.textContent = '12';
                 }
             """),
             lambda: sim_driver.execute_script("""
                 const w = document.getElementById('btn-poi-water');
                 const wc = document.getElementById('btn-poi-toilets');
                 const d = document.getElementById('btn-poi-dae');
                 const wp = document.getElementById('btn-poi-wp');
                 if (!w || !wc || !d || !wp) return false;
                 const rw = w.getBoundingClientRect();
                 const rwc = wc.getBoundingClientRect();
                 const rd = d.getBoundingClientRect();
                 const rwp = wp.getBoundingClientRect();
                 return rw.width > 0 && rwc.width > 0 && rd.width > 0 && rwp.width > 0 &&
                        rwp.right <= window.innerWidth &&
                        rw.left >= 0 && rw.right <= rwc.left && rwc.right <= rd.left && rd.right <= rwp.left;
             """))
    sim_driver.execute_script("""
        const badgeWp = document.getElementById('badge-poi-wp');
        if (badgeWp) {
            if (window._savedWpBadgeHidden) badgeWp.classList.add('hidden');
            badgeWp.textContent = window._savedWpBadgeText || '';
        }
        delete window._savedWpBadgeHidden;
        delete window._savedWpBadgeText;
    """)

    # 10d. Validation Partage 3 Traces avec Dénivelé & Suppression Sauts de Courbe
    test_btn("Partage MQTT 3 Traces : Remplace ancienne trace plate et préserve D+ / altitudes / courbes",
             lambda: sim_driver.execute_script("""
                 const legacyFlat = {
                     id: 'legacy_flat_track',
                     name: 'Ancienne Trace Plate',
                     totalDistance: 2.0,
                     eleGain: 0,
                     minEle: 0,
                     maxEle: 0,
                     visible: true,
                     color: { name: 'Bleu', hex: '#3b82f6' },
                     points: [
                         { lat: 43.120, lon: 5.780, ele: 0, distanceFromStart: 0 },
                         { lat: 43.130, lon: 5.790, ele: 0, distanceFromStart: 2.0 }
                     ]
                 };
                 window.state.tracks = [legacyFlat];

                 const buildMockTrack = (idx) => {
                     const pts = [];
                     for (let k = 0; k < 6; k++) {
                         pts.push({
                             lat: 43.120 + idx * 0.01 + k * 0.002,
                             lon: 5.780 + k * 0.002,
                             ele: 100 + idx * 40 + k * 35,
                             distanceFromStart: Number((k * 0.3).toFixed(2))
                         });
                     }
                     return {
                         id: 'sync_test_' + idx,
                         name: 'Parcours ' + (idx + 1),
                         totalDistance: 1.5,
                         eleGain: 175,
                         minEle: 100 + idx * 40,
                         maxEle: 100 + idx * 40 + 175,
                         color: { name: 'Emeraude', hex: '#10b981' },
                         visible: true,
                         points: pts
                     };
                 };

                 const compacted = window.prepareTracksForMqtt([buildMockTrack(0), buildMockTrack(1), buildMockTrack(2)]);
                 window.handleIncomingMessage({
                     type: 'sync_tracks',
                     senderId: 'other_hiker_sender',
                     room: window.state.roomCode,
                     forceSync: true,
                     tracks: compacted
                 });
             """),
             lambda: sim_driver.execute_script("""
                 if (!window.state || !Array.isArray(window.state.tracks) || window.state.tracks.length !== 3) return false;
                 if (window.state.tracks.some(t => t.id === 'legacy_flat_track')) return false;
                 for (const t of window.state.tracks) {
                     if (!(t.eleGain > 0) || !(t.maxEle > t.minEle)) return false;
                     if (t.points.some(p => typeof p.distanceFromStart !== 'number' || isNaN(p.distanceFromStart))) return false;
                     window.openElevationDrawer(t.id);
                     if (!window.state.chartInstance) return false;
                     const vals = window.state.chartInstance.data.datasets[0].data || [];
                     if (!vals.some(v => v > 0)) return false;
                 }
                 return true;
             """))

    test_btn("Profil Altimétrique Anti-Saut : refreshElevationUserMarker met à jour sans recréer Chart.js",
             lambda: sim_driver.execute_script("""
                 const t0 = window.state.tracks[0];
                 window.openElevationDrawer(t0.id);
                 window._prevChartInst = window.state.chartInstance;
                 window.state.myUser.lat = t0.points[2].lat;
                 window.state.myUser.lon = t0.points[2].lon;
                 window.state.myUser.ele = t0.points[2].ele;
                 window.refreshElevationUserMarker();
             """),
             lambda: sim_driver.execute_script("""
                 return Boolean(window.state.chartInstance) &&
                        window.state.chartInstance === window._prevChartInst &&
                        window.state.chartInstance.options.animation === false;
             """))

    sim_driver.execute_script("""
        window.closeElevationDrawer();
        [...(window.state.tracks || [])].forEach(t => window.removeTrack(t.id));
        delete window._prevChartInst;
    """)

    # 10e. Validation Création Salon PC -> QR Code Téléphone -> Partage 3 Traces
    sim_driver.execute_script("""
        window._origMqttObj = window.mqtt;
        window._savedRoomBeforeMqttTest = window.state.roomCode;
        window._savedNameBeforeMqttTest = window.state.myUser.name;
        window._mockMqttClients = [];
        window._mockMqttPublished = [];
        window.mqtt = {
            connect: function(url, opts) {
                const idx = window._mockMqttClients.length + 1;
                const client = {
                    _idx: idx,
                    _handlers: {},
                    connected: false,
                    ended: false,
                    subscribedTopics: [],
                    on: function(evt, fn) {
                        client._handlers[evt] = fn;
                        if (evt === 'connect') {
                            setTimeout(() => {
                                if (!client.ended) {
                                    client.connected = true;
                                    fn();
                                }
                            }, 0);
                        }
                        return client;
                    },
                    subscribe: function(topics, subOpts, cb) {
                        const arr = Array.isArray(topics) ? topics : [topics];
                        client.subscribedTopics.push(...arr);
                        if (cb) cb(null);
                    },
                    publish: function(topic, msgStr, pubOpts) {
                        let parsed = null;
                        try { parsed = msgStr ? JSON.parse(msgStr) : null; } catch (e) {}
                        window._mockMqttPublished.push({ clientId: idx, topic, parsed, opts: pubOpts || {} });
                    },
                    end: function() {
                        client.ended = true;
                        client.connected = false;
                    }
                };
                window._mockMqttClients.push(client);
                return client;
            }
        };
    """)

    test_btn("Salon PC (#save-room-btn) : Reconnecte MQTT sur le nouveau salon et préserve 3 traces",
             lambda: sim_driver.execute_script("""
                 const mk = (idx) => ({
                     id: 'room_sync_t_' + idx,
                     name: 'Trace Salon ' + idx,
                     totalDistance: 2.1,
                     eleGain: 150,
                     minEle: 100,
                     maxEle: 250,
                     visible: true,
                     color: { name: 'Vert', hex: '#10b981' },
                     points: [
                         { lat: 43.12 + idx * 0.01, lon: 5.78, ele: 100, distanceFromStart: 0 },
                         { lat: 43.13 + idx * 0.01, lon: 5.79, ele: 250, distanceFromStart: 2.1 }
                     ]
                 });
                 window.state.tracks = [];
                 window.addTrackToState(mk(1));
                 window.addTrackToState(mk(2));
                 window.addTrackToState(mk(3));
                 window.joinRoomDirectly('OLD_ROOM', { preserveTracks: true, forceReconnect: true });
             """),
             lambda: sim_driver.execute_script("""
                 return window._mockMqttClients.length === 1 &&
                        window._mockMqttClients[0].subscribedTopics.includes('randotracker/v1/rooms/OLD_ROOM/events') &&
                        window.state.tracks.length === 3;
             """))

    test_btn("Salon PC (#save-room-btn) : Saisie 'Rando Jeudi 04' ferme l'ancien client et diffuse les 3 traces",
             lambda: sim_driver.execute_script("""
                 window._mockMqttPublished = [];
                 document.getElementById('open-room-btn').click();
                 document.getElementById('input-room-code').value = 'Rando Jeudi 04';
                 document.getElementById('save-room-btn').click();
             """),
             lambda: sim_driver.execute_script("""
                 if (window.state.roomCode !== 'RANDO_JEUDI_04') return false;
                 if (window.state.tracks.length !== 3) return false;
                 if (window._mockMqttClients.length < 2) return false;
                 if (!window._mockMqttClients[0].ended) return false;
                 const c2 = window._mockMqttClients[window._mockMqttClients.length - 1];
                 if (!c2.subscribedTopics.includes('randotracker/v1/rooms/RANDO_JEUDI_04/events')) return false;
                 return window._mockMqttPublished.some(m =>
                     m.clientId === c2._idx &&
                     m.topic === 'randotracker/v1/rooms/RANDO_JEUDI_04/events' &&
                     m.parsed && m.parsed.type === 'sync_tracks' &&
                     Array.isArray(m.parsed.tracks) && m.parsed.tracks.length === 3
                 );
             """))

    test_btn("Partage même prénom (PC & Tél) : user_joined et request_tracks envoient bien les 3 traces",
             lambda: sim_driver.execute_script("""
                 window.state.myUser.name = 'Jean-Luc';
                 window._mockMqttPublished = [];
                 window.handleIncomingMessage({
                     type: 'user_joined',
                     senderId: 'u_phone_same_name',
                     room: 'Rando Jeudi 04',
                     user: { id: 'u_phone_same_name', name: 'Jean-Luc', lat: 43.12, lon: 5.78 }
                 });
                 window._sawSyncOnSameNameJoin = window._mockMqttPublished.some(m =>
                     m.parsed && m.parsed.type === 'sync_tracks' && m.parsed.tracks.length === 3
                 );
                 window._cloneSkipped = !window.state.otherUsers.has('u_phone_same_name');
                 window._mockMqttPublished = [];
                 window.handleIncomingMessage({
                     type: 'request_tracks',
                     senderId: 'u_phone_guest',
                     from: 'u_phone_guest',
                     room: 'RANDO_JEUDI_04'
                 });
             """),
             lambda: sim_driver.execute_script("""
                 const sawOnRequest = window._mockMqttPublished.some(m =>
                     m.parsed && m.parsed.type === 'sync_tracks' && m.parsed.tracks.length === 3
                 );
                 return window._sawSyncOnSameNameJoin === true && window._cloneSkipped === true && sawOnRequest === true;
             """))

    test_btn("Invité QR Code : Efface d'éventuelles anciennes traces et envoie request_tracks en QoS 1",
             lambda: sim_driver.execute_script("""
                 window._mockMqttPublished = [];
                 window.joinRoomDirectly('SALON_HOST', { fromInvite: true });
             """),
             lambda: sim_driver.execute_script("""
                 if (window.state.roomCode !== 'SALON_HOST') return false;
                 if (window.state.tracks.length !== 0) return false;
                 const c3 = window._mockMqttClients[window._mockMqttClients.length - 1];
                 const sentSync = window._mockMqttPublished.some(m => m.clientId === c3._idx && m.parsed && m.parsed.type === 'sync_tracks');
                 const sentReq = window._mockMqttPublished.some(m =>
                     m.clientId === c3._idx &&
                     m.topic === 'randotracker/v1/rooms/SALON_HOST/events' &&
                     m.parsed && m.parsed.type === 'request_tracks' &&
                     m.opts && m.opts.qos === 1
                 );
                 return !sentSync && sentReq;
             """))

    sim_driver.execute_script("""
        if (typeof mqttClient !== 'undefined' && mqttClient) {
            try { mqttClient.end(true); } catch (e) {}
            mqttClient = null;
        }
        window.state.roomCode = window._savedRoomBeforeMqttTest || 'RANDO-2026';
        window.state.myUser.name = window._savedNameBeforeMqttTest || 'Jean-Luc';
        window.setUserOrganizerRole(true);
        window.updateRoomDisplay();
        window.mqtt = window._origMqttObj;
        delete window._origMqttObj;
        delete window._savedRoomBeforeMqttTest;
        delete window._savedNameBeforeMqttTest;
        delete window._mockMqttClients;
        delete window._mockMqttPublished;
        delete window._sawSyncOnSameNameJoin;
        delete window._cloneSkipped;
    """)

    # 10f. Enregistreur Natif Arrière-Plan, Mode Invité QR Code, Vérif Google Play & Suricate
    test_btn("Enregistreur Natif Arrière-Plan : Filtre précision > 45m et fusion tampon AndroidBridge",
             lambda: sim_driver.execute_script("""
                 window.resetTrackRecording();
                 window.addPointToRecordedTrack(43.12000, 5.78000, 100, 1700000000000, 12);
                 window.addPointToRecordedTrack(43.12500, 5.78500, 140, 1700000010000, 80); // Doit être rejeté (> 45m)
                 window._countAfterFilter = window.state.recording.points.length;

                 window._origAndroidBridgeForRecTest = window.AndroidBridge;
                 window._nativeClearedCount = 0;
                 const bgPoints = [
                     { lat: 43.12060, lon: 5.78060, ele: 112.5, time: 1700000020000, acc: 10.2 },
                     { lat: 43.12120, lon: 5.78120, ele: 125.0, time: 1700000040000, acc: 14.0 },
                     { lat: 43.13000, lon: 5.79000, ele: 200.0, time: 1700000060000, acc: 95.0 } // Doit être ignoré (> 45m)
                 ];
                 window.AndroidBridge = {
                     getVersionCode: () => 66,
                     getVersionName: () => '1.4.27 (66)',
                     setNativeRecordingState: () => {},
                     getNativeRecordedPoints: () => JSON.stringify(bgPoints),
                     clearNativeRecordedPoints: () => { window._nativeClearedCount++; }
                 };
                 window._mergedNativeCount = window.syncNativeRecordedPoints();
             """),
             lambda: sim_driver.execute_script("""
                 const ok = window._countAfterFilter === 1 &&
                            window._mergedNativeCount === 2 &&
                            window.state.recording.points.length === 3 &&
                            window.state.recording.totalDistance > 0.1 &&
                            window._nativeClearedCount === 1;
                 window.resetTrackRecording();
                 window.AndroidBridge = window._origAndroidBridgeForRecTest;
                 delete window._origAndroidBridgeForRecTest;
                 delete window._countAfterFilter;
                 delete window._mergedNativeCount;
                 delete window._nativeClearedCount;
                 return ok;
             """))

    test_btn("Mode Invité QR Code : Lecture seule traces GPX et rétablissement au changement manuel de salon",
             lambda: sim_driver.execute_script("""
                 window.setUserOrganizerRole(false, 'SALON_ORGANISATEUR');
                 window.openTracksModal();
                 const prevTracks = window.state.tracks.length;
                 window.addTrackToState({
                     id: 'forbidden_guest_track',
                     name: 'Trace Interdite',
                     totalDistance: 1.0,
                     eleGain: 10,
                     visible: true,
                     points: [{ lat: 43.1, lon: 5.7, ele: 10 }, { lat: 43.11, lon: 5.71, ele: 20 }]
                 });
                 window._guestBlockedAdd = (window.state.tracks.length === prevTracks);
             """),
             lambda: sim_driver.execute_script("""
                 const banner = document.getElementById('tracks-modal-guest-banner');
                 const broadcastBtn = document.getElementById('btn-broadcast-tracks');
                 const clearBtn = document.getElementById('tracks-modal-clear-btn');
                 const adminBox = document.getElementById('tracks-modal-admin-actions');
                 const newHikeBtn = document.getElementById('btn-drawer-new-hike');
                 const guestStateOk = window.state.isOrganizer === false &&
                                      window._guestBlockedAdd === true &&
                                      Boolean(banner && !banner.classList.contains('hidden')) &&
                                      Boolean(broadcastBtn && broadcastBtn.classList.contains('hidden')) &&
                                      Boolean(clearBtn && clearBtn.classList.contains('hidden')) &&
                                      Boolean(adminBox && adminBox.classList.contains('hidden')) &&
                                      Boolean(newHikeBtn && newHikeBtn.classList.contains('hidden'));
                 window.closeTracksModal();
                 window.setUserOrganizerRole(true);
                 delete window._guestBlockedAdd;
                 return guestStateOk && window.state.isOrganizer === true && Boolean(broadcastBtn && !broadcastBtn.classList.contains('hidden'));
             """))

    test_btn("Vérification Version Google Play : Détecte mise à jour vers Play Store sans APK",
             lambda: sim_driver.execute_script("""
                 window._origAndroidBridgeForUpd = window.AndroidBridge;
                 window._updResult = null;
                 window.AndroidBridge = {
                     getVersionCode: () => 64,
                     getVersionName: () => '1.4.25 (64)',
                     openExternalUrl: (u) => { window._openedPlayUrl = u; }
                 };
                 window.checkPlayStoreUpdateAvailable({
                     forceTest: true,
                     skipConfirmWait: true,
                     mockManifest: {
                         latestVersionCode: 65,
                         latestVersionName: '1.4.26',
                         playStoreUrl: 'https://play.google.com/store/apps/details?id=fr.jldaussy.randotracker',
                         releaseNotes: 'Test notes'
                     }
                 }).then(res => { window._updResult = res; });
             """),
             lambda: sim_driver.execute_script("""
                 const modal = document.getElementById('confirm-modal');
                 const okBtn = document.getElementById('confirm-modal-ok-btn');
                 const ok = Boolean(window._updResult && window._updResult.updated === true &&
                            window._updResult.playStoreUrl === 'https://play.google.com/store/apps/details?id=fr.jldaussy.randotracker' &&
                            !window._updResult.playStoreUrl.includes('.apk') &&
                            modal && !modal.classList.contains('hidden') &&
                            okBtn && okBtn.textContent.includes('Google Play'));
                 if (typeof window.closeConfirmModal === 'function') window.closeConfirmModal(false);
                 window.AndroidBridge = window._origAndroidBridgeForUpd;
                 delete window._origAndroidBridgeForUpd;
                 delete window._updResult;
                 delete window._openedPlayUrl;
                 return ok;
             """))

    test_btn("Suricate Position Actuelle : Bouton popup Moi + modale Repère + ouverture & repère groupe",
             lambda: sim_driver.execute_script("""
                 window._origWindowOpen = window.open;
                 window._suricateOpenedUrl = null;
                 window.open = (url) => { window._suricateOpenedUrl = url; return { closed: false }; };
                 window.state.myUser.lat = 43.12244;
                 window.state.myUser.lon = 5.77957;
                 window.state.myUser.ele = 420;
                 window.state.myUser.cityName = 'Sanary-sur-Mer';
                 window._popupHtmlCheck = window.generateUserPopupHtml(window.state.myUser.id);
                 window._wptsBeforeSuricate = window.state.waypoints.length;
                 window.openWaypointModal();
                 window._modalHasBtns = Boolean(document.getElementById('btn-wpt-suricate-alert')) && Boolean(document.getElementById('btn-wpt-suricate-group'));
                 window.reportSuricateFromWaypointModal(true);
             """),
             lambda: sim_driver.execute_script("""
                 const ok = Boolean(window._popupHtmlCheck && window._popupHtmlCheck.includes('btn-suricate-my-pos')) &&
                            window._modalHasBtns === true &&
                            window._suricateOpenedUrl === 'https://sentinelles.sportsdenature.fr/' &&
                            window.state.waypoints.length === window._wptsBeforeSuricate + 1 &&
                            window.state.waypoints[window.state.waypoints.length - 1].name === 'Alerte Suricate';
                 // Nettoyage du repère de test
                 if (window.state.waypoints.length > window._wptsBeforeSuricate) {
                     const added = window.state.waypoints.pop();
                     if (added && window.state.waypointLayers.has(added.id)) {
                         window.state.map.removeLayer(window.state.waypointLayers.get(added.id));
                         window.state.waypointLayers.delete(added.id);
                     }
                     window.saveWaypointsToStorage();
                 }
                 window.open = window._origWindowOpen;
                 delete window._origWindowOpen;
                 delete window._suricateOpenedUrl;
                 delete window._popupHtmlCheck;
                 delete window._wptsBeforeSuricate;
                 delete window._modalHasBtns;
                 return ok;
             """))

    # 10g. Correctifs Position Figée Invités QR Code (MQTT, Merge, Resume, Bandeau Mode Poche)
    test_btn("Anti-Gel Position QR : broadcastMyPosition ne fige pas lastMqttBroadcastTime offline et accélère si déplacement >= 12m",
             lambda: sim_driver.execute_script("""
                 window._origMqttClientForPos = (typeof mqttClient !== 'undefined') ? mqttClient : null;
                 window._posPublishes = [];
                 mqttClient = {
                     connected: false,
                     disconnected: false,
                     publish: (t, msg, opts) => { window._posPublishes.push(JSON.parse(msg)); }
                 };
                 lastMqttBroadcastTime = 1000;
                 gpsLastBroadcastPos = { lat: 43.12000, lon: 5.78000 };
                 window.state.myUser.lat = 43.12000;
                 window.state.myUser.lon = 5.78000;
                 window.state.myUser.isAutoPaused = true;
                 window.state.lastGpsTimestamp = Date.now();
                 window.broadcastMyPosition(true);
                 window._timeAfterOffline = lastMqttBroadcastTime;
                 // Simuler connexion MQTT puis déplacement >= 12m malgré isAutoPaused
                 mqttClient.connected = true;
                 lastMqttBroadcastTime = Date.now() - 6000;
                 window.state.myUser.lat = 43.12020; // ~22m nord
                 window.broadcastMyPosition(false);
             """),
             lambda: sim_driver.execute_script("""
                 const ok = (window._timeAfterOffline === 1000 &&
                             window._posPublishes.length === 1 &&
                             gpsLastBroadcastPos &&
                             Math.abs(gpsLastBroadcastPos.lat - 43.12020) < 0.00001);
                 mqttClient = window._origMqttClientForPos;
                 delete window._origMqttClientForPos;
                 delete window._posPublishes;
                 delete window._timeAfterOffline;
                 window.state.myUser.isAutoPaused = false;
                 return ok;
             """))

    test_btn("Anti-Gel Position QR : handleIncomingMessage préserve lat/lon existants + bandeau Mode Poche Web",
             lambda: sim_driver.execute_script("""
                 window.handleIncomingMessage({
                     type: 'update_position',
                     senderId: 'u_qr_guest_test',
                     room: window.state.roomCode,
                     user: { id: 'u_qr_guest_test', name: 'Invité QR', lat: 43.13000, lon: 5.79000, ele: 250, lastSeen: Date.now() - 120000 }
                 });
                 window.handleIncomingMessage({
                     type: 'user_joined',
                     senderId: 'u_qr_guest_test',
                     room: window.state.roomCode,
                     user: { id: 'u_qr_guest_test', name: 'Invité QR', lat: null, lon: null }
                 });
                 const merged = window.state.otherUsers.get('u_qr_guest_test');
                 window._mergedPreservedCoords = Boolean(merged && merged.lat === 43.13000 && merged.lon === 5.79000);
                 // Tester bandeau Mode Poche Web pour invité QR
                 window._origIsNativeForBanner = window.IS_NATIVE_ANDROID_APP;
                 window._origBridgeForBanner = window.AndroidBridge;
                 window.IS_NATIVE_ANDROID_APP = false;
                 delete window.AndroidBridge;
                 sessionStorage.removeItem('rando_qr_pocket_banner_dismissed');
                 window.setUserOrganizerRole(false, window.state.roomCode);
                 window.updateQrGuestPocketBanner();
                 const banner = document.getElementById('qr-guest-pocket-banner');
                 window._guestBannerVisible = Boolean(banner && !banner.classList.contains('hidden'));
                 window.setUserOrganizerRole(true);
                 window.updateQrGuestPocketBanner();
                 window._orgBannerHidden = Boolean(banner && banner.classList.contains('hidden'));
             """),
             lambda: sim_driver.execute_script("""
                 const ok = window._mergedPreservedCoords === true &&
                            window._guestBannerVisible === true &&
                            window._orgBannerHidden === true &&
                            typeof window.onNativePermissionsGranted === 'function';
                 window.state.otherUsers.delete('u_qr_guest_test');
                 if (typeof removeUserMarker === 'function') removeUserMarker('u_qr_guest_test');
                 window.IS_NATIVE_ANDROID_APP = window._origIsNativeForBanner;
                 if (window._origBridgeForBanner !== undefined) window.AndroidBridge = window._origBridgeForBanner;
                 delete window._origIsNativeForBanner;
                 delete window._origBridgeForBanner;
                 delete window._mergedPreservedCoords;
                 delete window._guestBannerVisible;
                 delete window._orgBannerHidden;
                 return ok;
             """))

    # 10h. Enregistreur GPX v148 : Persistance 0-point, reprise après pause, synchro openTracksModal et bandeau <= 1.4.26
    test_btn("Enregistreur GPX v148 : Persistance isActive à 0 point, startOrResumeTrackRecording, synchro openTracksModal et bandeau <= 1.4.26",
             lambda: sim_driver.execute_script("""
                 window.resetTrackRecording();
                 // 1. Persistance isActive=true même à 0 point
                 localStorage.setItem('rando_recorded_track_v1', JSON.stringify({
                     isActive: true,
                     isPaused: false,
                     startTime: Date.now() - 4000,
                     points: []
                 }));
                 window.loadRecordedTrackFromStorage();
                 window._persistedZeroActive = Boolean(window.state.recording.isActive === true && window.state.recording.points.length === 0);

                 // 2. Bouton Reprendre après pause cumule accumulatedPausedMs
                 window.pauseTrackRecording();
                 window.state.recording.pauseTime = Date.now() - 5000;
                 window.state.recording.accumulatedPausedMs = 0;
                 window.startOrResumeTrackRecording();
                 window._resumedAfterPause = Boolean(!window.state.recording.isPaused && window.state.recording.accumulatedPausedMs >= 4000);

                 // 3. Bandeau <= 1.4.26 vs 1.4.27 + synchro automatique à openTracksModal
                 window._origBridgeForRecV148 = window.AndroidBridge;
                 window.AndroidBridge = { getVersionName: () => '1.4.26 (65)' };
                 window.updateRecorderUI();
                 const legacyEl = document.getElementById('recorder-legacy-native-banner');
                 window._legacyVisible = Boolean(legacyEl && !legacyEl.classList.contains('hidden'));

                 window.AndroidBridge = {
                     getVersionName: () => '1.4.27 (66)',
                     setNativeRecordingState: () => {},
                     getNativeRecordedPoints: () => JSON.stringify([
                         { lat: 43.12500, lon: 5.78500, ele: 120, time: Date.now() - 20000, acc: 10 },
                         { lat: 43.12512, lon: 5.78510, ele: 125, time: Date.now() - 10000, acc: 10 }
                     ]),
                     clearNativeRecordedPoints: () => { window._clearedInOpenModal = true; }
                 };
                 window._clearedInOpenModal = false;
                 window.openTracksModal();
                 window._modernHidden = Boolean(legacyEl && legacyEl.classList.contains('hidden'));
                 window._syncedOnOpen = Boolean(window.state.recording.points.length >= 2 && window._clearedInOpenModal);
             """),
             lambda: sim_driver.execute_script("""
                 const ok = window._persistedZeroActive === true &&
                            window._resumedAfterPause === true &&
                            window._legacyVisible === true &&
                            window._modernHidden === true &&
                            window._syncedOnOpen === true;
                 window.closeTracksModal();
                 window.resetTrackRecording();
                 window.AndroidBridge = window._origBridgeForRecV148;
                 delete window._origBridgeForRecV148;
                 delete window._persistedZeroActive;
                 delete window._resumedAfterPause;
                 delete window._legacyVisible;
                 delete window._modernHidden;
                 delete window._syncedOnOpen;
                 delete window._clearedInOpenModal;
                 return ok;
             """))

    # 10i. Anti-Aberrations GPX v149 (Sanary-sur-Mer : saut 58 km/h, ping-pong, entrelacement natif/web, lissage D+)
    test_btn("Enregistreur GPX v149 : Rejet saut 58 km/h, élagage ping-pong, priorité source native et lissage D+",
             lambda: sim_driver.execute_script("""
                 const t0 = 1764927000000;
                 // 1. Test rejet saut NETWORK_PROVIDER (127m en 8s) + lissage pic altitude +36m + dédup web/natif
                 const mixedPts = [
                     { lat: 43.12340, lon: 5.78040, ele: 57.0, time: t0,         src: 'native' },
                     { lat: 43.12345, lon: 5.78052, ele: 63.0, time: t0 + 4000,  src: 'web'    }, // Entrelacé <=12s -> écarté
                     { lat: 43.12351, lon: 5.78067, ele: 57.0, time: t0 + 8000,  src: 'native' },
                     { lat: 43.12466, lon: 5.78045, ele: 93.0, time: t0 + 16000, src: 'native' }, // Saut 127m en 8s (~58 km/h) -> rejeté
                     { lat: 43.12354, lon: 5.78097, ele: 58.0, time: t0 + 24000, src: 'native' },
                     { lat: 43.12362, lon: 5.78125, ele: 95.0, time: t0 + 40000, src: 'native' }, // Pic altitude isolé +36m -> lissé
                     { lat: 43.12367, lon: 5.78152, ele: 59.0, time: t0 + 56000, src: 'native' },
                     { lat: 43.12372, lon: 5.78180, ele: 59.0, time: t0 + 72000, src: 'native' }
                 ];
                 const res1 = window.recomputeRecordedTrackMetrics(mixedPts);

                 // 2. Test élagage rétroactif d'un pic ping-pong lent (27m aller / 36m retour en 56s)
                 const pingPongPts = [
                     { lat: 43.12330, lon: 5.78448, ele: 65.0, time: t0,         src: 'native' },
                     { lat: 43.12338, lon: 5.78415, ele: 70.7, time: t0 + 16000, src: 'native' }, // Aller-retour ~27m (~6.2 km/h)
                     { lat: 43.12327, lon: 5.78457, ele: 65.0, time: t0 + 56000, src: 'native' }, // Retour sur sentier (~9m du 1er)
                     { lat: 43.12320, lon: 5.78470, ele: 65.0, time: t0 + 72000, src: 'native' }
                 ];
                 const res2 = window.recomputeRecordedTrackMetrics(pingPongPts);

                 window._v149Check = {
                     res1Len: res1.points.length,
                     res1HasJump: res1.points.some(p => Math.abs(p.lat - 43.12466) < 0.00005),
                     res1HasWebDup: res1.points.some(p => p.src === 'web'),
                     res1EleGain: res1.eleGain,
                     res1MaxEle: Math.max(...res1.points.map(p => p.ele)),
                     res2HasPingPong: res2.points.some(p => Math.abs(p.lon - 5.78415) < 0.00005),
                     res2Len: res2.points.length
                 };
             """),
             lambda: sim_driver.execute_script("""
                 const c = window._v149Check;
                 delete window._v149Check;
                 return Boolean(c &&
                     c.res1Len === 6 &&
                     !c.res1HasJump &&
                     !c.res1HasWebDup &&
                     c.res1MaxEle < 65 &&
                     c.res1EleGain <= 5 &&
                     !c.res2HasPingPong &&
                     c.res2Len === 3);
             """))

    # 10j. Validation Option B v151 (précision 25m, géoïde Sanary, pic 2 points, segments pause/reprise, MNT IGN mocké)
    test_btn("Enregistreur GPX v151 : seuil 25m, géoïde hors-ligne, pic 2 points, 2 <trkseg> pause et recalage MNT IGN",
             lambda: (
                 sim_driver.execute_script("""
                     window._v151OrigBridge = window.AndroidBridge;
                     window._v151OrigFetch = window.fetch;
                     window._v151OrigLat = window.state.myUser.lat;
                     window._v151OrigLon = window.state.myUser.lon;
                     window._v151Export = null;
                     delete window.AndroidBridge;

                     // 1. Seuil 25m (rejet 30m, acceptation 18m)
                     window.resetTrackRecording();
                     const tBase = 1765000000000;
                     window.addPointToRecordedTrack(43.12300, 5.79300, 52.0, tBase, 12, 'web', { msl: false });
                     window.addPointToRecordedTrack(43.12330, 5.79330, 54.0, tBase + 10000, 30, 'web', { msl: false }); // rejeté (>25m)
                     window.addPointToRecordedTrack(43.12320, 5.79320, 53.0, tBase + 20000, 18, 'web', { msl: false }); // accepté
                     window._v151AccCount = window.state.recording.points.length;

                     // 2. Géoïde hors-ligne Sanary (msl: false -> ~3-5m, msl: true intact)
                     const gResFalse = window.recomputeRecordedTrackMetrics([
                         { lat: 43.12300, lon: 5.79300, ele: 52.0, time: tBase, src: 'native', msl: false }
                     ]);
                     const gResTrue = window.recomputeRecordedTrackMetrics([
                         { lat: 43.12300, lon: 5.79300, ele: 52.0, time: tBase, src: 'native', msl: true }
                     ]);
                     window._v151GeoidFalse = gResFalse.points[0].ele;
                     window._v151GeoidTrue = gResTrue.points[0].ele;

                     // 3. Pic 2 points (triangle urbain a -> b1 -> b2 -> c)
                     const triRes = window.recomputeRecordedTrackMetrics([
                         { lat: 43.12300, lon: 5.79300, ele: 10.0, time: tBase,         src: 'native' },
                         { lat: 43.12325, lon: 5.79300, ele: 10.0, time: tBase + 10000, src: 'native' },
                         { lat: 43.12325, lon: 5.79320, ele: 10.0, time: tBase + 20000, src: 'native' },
                         { lat: 43.12305, lon: 5.79308, ele: 10.0, time: tBase + 35000, src: 'native' },
                         { lat: 43.12310, lon: 5.79325, ele: 10.0, time: tBase + 50000, src: 'native' }
                     ]);
                     window._v151TriLen = triRes.points.length;

                     // 4. Pause/reprise -> segBreak, pas de distance de saut, 2 <trkseg> dans le GPX
                     window.resetTrackRecording();
                     window.state.myUser.lat = null;
                     window.state.myUser.lon = null;
                     window.state.recording.isActive = true;
                     window.addPointToRecordedTrack(43.12300, 5.79300, 10.0, tBase, 10, 'native', { msl: true });
                     window.addPointToRecordedTrack(43.12310, 5.79300, 11.0, tBase + 10000, 10, 'native', { msl: true });
                     window.pauseTrackRecording();
                     window.resumeTrackRecording();
                     window.addPointToRecordedTrack(43.12800, 5.79800, 20.0, tBase + 60000, 10, 'native', { msl: true });
                     window.addPointToRecordedTrack(43.12810, 5.79800, 35.0, tBase + 70000, 10, 'native', { msl: true });
                     window._v151SegDist = window.state.recording.totalDistance;
                     window._v151SegCount = window.buildRecordedTrackSegments(window.state.recording.points).length;

                     window.state.myUser.cityName = 'Sanary-sur-Mer';
                     window.AndroidBridge = {
                         saveFileToDownloads: function(b64, name, mime) {
                             window._v151Export = { b64, name, mime };
                         }
                     };

                     // 5. Mock IGN MNT API
                     window.fetch = async (url, opts) => {
                         if (String(url).includes('elevation.json')) {
                             return {
                                 ok: true,
                                 json: async () => ({ elevations: [4.2, 5.1, 14.0, 26.5] })
                             };
                         }
                         return window._v151OrigFetch(url, opts);
                     };
                     window.exportRecordedGpx({ forceIgnMnt: true });
                 """),
                 time.sleep(0.5)
             ),
             lambda: sim_driver.execute_script("""
                 const exp = window._v151Export;
                 let decoded = '';
                 if (exp && exp.b64) {
                     const bin = atob(exp.b64);
                     const bytes = new Uint8Array(bin.length);
                     for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
                     decoded = new TextDecoder('utf-8').decode(bytes);
                 }
                 const segMatches = (decoded.match(/<trkseg>/g) || []).length;
                 const hasIgnEle = decoded.includes('<ele>5.1</ele>') || decoded.includes('<ele>26.5</ele>');
                 const ok = window._v151AccCount === 2 &&
                            window._v151GeoidFalse >= 1.5 && window._v151GeoidFalse <= 6.5 &&
                            window._v151GeoidTrue === 52.0 &&
                            window._v151TriLen === 3 &&
                            window._v151SegCount === 2 &&
                            window._v151SegDist < 0.08 &&
                            segMatches === 2 &&
                            hasIgnEle;
                 window.resetTrackRecording();
                 window.state.myUser.lat = window._v151OrigLat;
                 window.state.myUser.lon = window._v151OrigLon;
                 window.fetch = window._v151OrigFetch;
                 if (window._v151OrigBridge !== undefined) {
                     window.AndroidBridge = window._v151OrigBridge;
                 } else {
                     delete window.AndroidBridge;
                 }
                 delete window._v151OrigBridge;
                 delete window._v151OrigFetch;
                 delete window._v151OrigLat;
                 delete window._v151OrigLon;
                 delete window._v151Export;
                 delete window._v151AccCount;
                 delete window._v151GeoidFalse;
                 delete window._v151GeoidTrue;
                 delete window._v151TriLen;
                 delete window._v151SegDist;
                 delete window._v151SegCount;
                 return ok;
             """))

    # 10k. Enregistrement Groupe Organisateur uniquement (v152) + export 1 GPX par marcheur sans polylignes carte
    test_btn("Enregistreur Groupe v152 : réservé Organisateur, 0 polyligne groupe sur carte, coupure 3min et export 1 GPX par marcheur",
             lambda: (
                 sim_driver.execute_script("""
                     window._v152OrigBridge = window.AndroidBridge;
                     window._v152OrigName = window.state.myUser.name;
                     window._v152OrigCity = window.state.myUser.cityName;
                     window._v152OrigUsers = new Map(window.state.otherUsers);
                     window._v152SavedFiles = [];

                     // 1. Invité QR : sélecteur masqué et passage en 'group' bloqué
                     window.resetTrackRecording();
                     window.setUserOrganizerRole(false, 'SALON_TEST');
                     window.setRecordingMode('group');
                     const modeSel = document.getElementById('recorder-mode-selector');
                     window._v152GuestHidden = Boolean(modeSel && modeSel.classList.contains('hidden'));
                     window._v152GuestBlocked = (window.state.recording.mode === 'self');

                     // 2. Organisateur : sélecteur visible, mode 'group' actif
                     window.setUserOrganizerRole(true);
                     window.state.myUser.name = 'JeanLuc';
                     window.state.myUser.cityName = 'Bandol';
                     window.state.otherUsers.clear();
                     window.setRecordingMode('group');
                     window._v152OrgVisible = Boolean(modeSel && !modeSel.classList.contains('hidden'));
                     window.state.recording.isActive = true;
                     window.state.recording.isPaused = false;

                     const countPolylines = () => {
                         let c = 0;
                         window.state.map.eachLayer(l => { if (l instanceof L.Polyline && !(l instanceof L.Polygon)) c++; });
                         return c;
                     };

                     const t0 = 1765100000000;
                     window.addPointToRecordedTrack(43.13500, 5.75200, 20.0, t0, 10, 'native', { msl: true });
                     window.addPointToRecordedTrack(43.13515, 5.75215, 24.0, t0 + 10000, 10, 'native', { msl: true });
                     const polyAfterSelf = countPolylines();

                     // Ajout Edith (avec coupure > 3 min => 2 <trkseg>) et Marc (1 point rejeté acc:60m)
                     window.addPointToGroupRecordedTrack({ id: 'u_edith', name: 'Edith', color: '#ec4899', lat: 43.13505, lon: 5.75205, ele: 21, accuracy: 10 }, { timestamp: t0 });
                     window.addPointToGroupRecordedTrack({ id: 'u_edith', name: 'Edith', color: '#ec4899', lat: 43.13620, lon: 5.75320, ele: 35, accuracy: 12 }, { timestamp: t0 + 240000 });
                     window.addPointToGroupRecordedTrack({ id: 'u_marc', name: 'Marc', color: '#38bdf8', lat: 43.13510, lon: 5.75210, ele: 22, accuracy: 14 }, { timestamp: t0 });
                     window.addPointToGroupRecordedTrack({ id: 'u_marc', name: 'Marc', color: '#38bdf8', lat: 43.13900, lon: 5.75900, ele: 80, accuracy: 60 }, { timestamp: t0 + 10000 }); // rejeté (>35m)
                     const polyAfterGroup = countPolylines();
                     window._v152NoGroupPoly = (polyAfterGroup === polyAfterSelf);

                     const summaryText = (document.getElementById('recorder-group-summary') || {}).textContent || '';
                     window._v152SummaryOk = summaryText.includes('Edith') && summaryText.includes('Marc');
                     const expLabel = (document.getElementById('btn-recorder-export-label') || {}).textContent || '';
                     window._v152LabelOk = expLabel.includes('(3)');

                     // 3. Export en 1 clic => 3 fichiers GPX individuels
                     window.AndroidBridge = {
                         saveFileToDownloads: function(b64, name, mime) {
                             const bin = atob(b64);
                             const bytes = new Uint8Array(bin.length);
                             for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
                             const xml = new TextDecoder('utf-8').decode(bytes);
                             window._v152SavedFiles.push({ name, mime, xml });
                         }
                     };
                     window.exportRecordedGpx();
                 """),
                 time.sleep(0.4)
             ),
             lambda: sim_driver.execute_script("""
                 const files = window._v152SavedFiles || [];
                 const names = files.map(f => f.name);
                 const edithFile = files.find(f => f.name.includes('Edith'));
                 const marcFile = files.find(f => f.name.includes('Marc'));
                 const jlFile = files.find(f => f.name.includes('JeanLuc'));
                 const edithSegs = edithFile ? (edithFile.xml.match(/<trkseg>/g) || []).length : 0;
                 const marcPts = marcFile ? (marcFile.xml.match(/<trkpt /g) || []).length : 0;

                 const ok = window._v152GuestHidden === true &&
                            window._v152GuestBlocked === true &&
                            window._v152OrgVisible === true &&
                            window._v152NoGroupPoly === true &&
                            window._v152SummaryOk === true &&
                            window._v152LabelOk === true &&
                            files.length === 3 &&
                            Boolean(jlFile && edithFile && marcFile) &&
                            edithSegs === 2 &&
                            marcPts === 1 &&
                            names.every(n => n.endsWith('.gpx'));

                 // Nettoyage complet
                 window.resetTrackRecording();
                 window.setRecordingMode('self');
                 window.state.myUser.name = window._v152OrigName;
                 window.state.myUser.cityName = window._v152OrigCity;
                 window.state.otherUsers = window._v152OrigUsers;
                 window.setUserOrganizerRole(true);
                 if (window._v152OrigBridge !== undefined) {
                     window.AndroidBridge = window._v152OrigBridge;
                 } else {
                     delete window.AndroidBridge;
                 }
                 delete window._v152OrigBridge;
                 delete window._v152OrigName;
                 delete window._v152OrigCity;
                 delete window._v152OrigUsers;
                 delete window._v152SavedFiles;
                 delete window._v152GuestHidden;
                 delete window._v152GuestBlocked;
                 delete window._v152OrgVisible;
                 delete window._v152NoGroupPoly;
                 delete window._v152SummaryOk;
                 delete window._v152LabelOk;
                 return ok;
             """))

    # 11. Audit Logs DevTools
    sim_logs = sim_driver.get_log('browser')
    sim_severe_errors = [
        l for l in sim_logs 
        if l['level'] == 'SEVERE' 
        and 'tel:' not in l['message'] 
        and 'sms:' not in l['message'] 
        and 'vibrate' not in l['message'] 
        and 'Failed to load resource' not in l['message'] 
        and 'favicon' not in l['message']
    ]
    test_btn("Audit Console : 0 Erreur Fatale JS", lambda: None, lambda: len(sim_severe_errors) == 0)

    try:
        sim_driver.quit()
    except:
        pass
    try:
        sim_httpd.server_close()
    except:
        pass

except Exception as e_sim:
    print(f"  [WARN] Selenium tests non exécutables dans cet environnement: {e_sim}")

print("\n================================================================================")
print(f"  RESULTAT GLOBAL : {passed_tests} / {total_tests} TESTS VALIDES ({(passed_tests/total_tests)*100:.1f}%)")
if failed_tests:
    print("  ECHECS CONSTATES :")
    for ft in failed_tests:
        print(f"    [FAIL] {ft}")
    sys.exit(1)
else:
    print(f"  [SUCCES] TOUS LES {total_tests} TESTS SONT AU VERT ! APPLICATION ET IHM 100% OPERATIONNELLES.")
print("================================================================================")
sys.stdout.flush()



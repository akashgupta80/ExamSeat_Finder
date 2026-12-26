const isLocalFrontend =
    location.protocol === "file:" ||
    (
        ["localhost", "127.0.0.1"].includes(location.hostname) &&
        location.port !== "8080"
    );

const API_BASE_URL = isLocalFrontend
    ? "http://localhost:8080/api"
    : "/api";

const HEARTBEAT_MS = 15000;
const SEARCH_TIMEOUT_MS = 15000;

console.log("Seat Finder API:", API_BASE_URL);

const searchView = document.getElementById("searchView");
const dashboardView = document.getElementById("dashboardView");

const searchForm = document.getElementById("searchForm");
const admissionInput = document.getElementById("admissionNo");
const searchButton = document.getElementById("searchButton");
const message = document.getElementById("message");

const visitorCount = document.getElementById("visitorCount");
const onlineCount = document.getElementById("onlineCount");
const onlineLabel = document.getElementById("onlineLabel");

const searchAgainBtn = document.getElementById("searchAgainBtn");
const studentNameDisplay = document.getElementById("studentNameDisplay");
const admissionDisplay = document.getElementById("admissionDisplay");
const programBadge = document.getElementById("programBadge");
const studentAvatar = document.getElementById("studentAvatar");
const upcomingExamContainer = document.getElementById("upcomingExamContainer");
const pastExamsContainer = document.getElementById("pastExamsContainer");
const togglePastExams = document.getElementById("togglePastExams");
const upcomingCount = document.getElementById("upcomingCount");
const pastCount = document.getElementById("pastCount");

let currentExamRecords = [];
let isPastExamsOpen = false;
let memoryVisitorId = null;
let greetingTimer = null;
let greetingDialog = null;

const shiftTimings = {
    "1": "10:00 AM – 01:00 PM",
    "2": "02:00 PM – 05:00 PM"
};

const shiftEndTimes = {
    "1": "13:00:00",
    "2": "17:00:00"
};

const PROGRAM_BADGE_CLASSES = {
    regular: "regular-program-details",
    back: "back-program-details",
    debarred: "debarred-program-details"
};

const EXAM_TYPE_PRIORITY = {
    regular: 1,
    back: 2,
    debarred: 3
};

function getTodayString() {
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(new Date());

    const values = Object.fromEntries(
        parts.map(part => [part.type, part.value])
    );

    return `${values.year}-${values.month}-${values.day}`;
}

function getISTTime() {
    return new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23"
    }).format(new Date());
}

function normalizeDate(dateValue) {
    return dateValue ? String(dateValue).substring(0, 10) : "";
}

function formatDate(dateValue) {
    const dateString = normalizeDate(dateValue);
    const match = dateString.match(/^(\d{4})-(\d{2})-(\d{2})$/);

    if (!match) {
        return dateValue ? String(dateValue) : "Not available";
    }

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(year, month - 1, day);

    const isRealDate =
        date.getFullYear() === year &&
        date.getMonth() === month - 1 &&
        date.getDate() === day;

    if (!isRealDate) return "Not available";

    return date.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function getShiftNumber(shift) {
    const number = String(shift ?? "").trim().match(/\d+/)?.[0];
    return shiftTimings[number] ? number : null;
}

function formatShift(shift) {
    const number = getShiftNumber(shift);
    return number ? `Shift ${number}` : (shift || "Not available");
}

function getExamTime(shift) {
    const number = getShiftNumber(shift);
    return number ? shiftTimings[number] : "Timing unavailable";
}

function showMessage(text, type = "info") {
    if (!message) return;

    message.textContent = text;
    message.className = `message ${type}`;
    message.hidden = !text;
}

function createTextElement(tag, text, className = "") {
    const element = document.createElement(tag);

    element.textContent = text == null || text === ""
        ? "Not available"
        : String(text);

    if (className) element.className = className;

    return element;
}

function createIcon(classes) {
    const icon = document.createElement("i");
    icon.className = classes;
    icon.setAttribute("aria-hidden", "true");

    return icon;
}

function generateId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
        return window.crypto.randomUUID();
    }

    if (!window.crypto || !window.crypto.getRandomValues) {
        throw new Error("Secure random generation is unavailable.");
    }

    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);

    return Array.from(
        bytes,
        byte => byte.toString(16).padStart(2, "0")
    ).join("");
}

function getExamType(record) {
    const section = String(record?.section ?? "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ");

    if (section.includes("debr")) return "debarred";
    if (section.includes("back paper")) return "back";

    return "regular";
}

function isDebarredRecord(record) {
    return getExamType(record) === "debarred";
}

function dateKey(record) {
    return normalizeDate(record.examDate);
}

function shiftKey(record) {
    return getShiftNumber(record.shift) || "9";
}

function isExamPast(record) {
    const examDate = dateKey(record);
    if (!examDate) return false;

    const today = getTodayString();

    if (examDate < today) return true;
    if (examDate > today) return false;

    // Exam is today: it is over once the shift end time has passed
    const endTime = shiftEndTimes[getShiftNumber(record.shift)];
    if (!endTime) return false;

    return getISTTime() >= endTime;
}

function updateProgramBadge(currentRecord, allRecords = []) {
    const badge = programBadge || document.getElementById("programBadge");

    if (!badge) {
        console.error("Program badge element not found!");
        return;
    }

    badge.replaceChildren();

    if (!Array.isArray(allRecords) || allRecords.length === 0) return;

    const upcomingDates = allRecords
        .filter(record => !isExamPast(record))
        .map(dateKey)
        .filter(Boolean)
        .sort();

    const selectedDate = upcomingDates.length
        ? upcomingDates[0]
        : allRecords.map(dateKey).filter(Boolean).sort().at(-1);

    if (!selectedDate) return;

    const selectedRecords = allRecords.filter(
        record => dateKey(record) === selectedDate
    );

    const selectedCategory = selectedRecords
        .map(getExamType)
        .sort((a, b) => EXAM_TYPE_PRIORITY[a] - EXAM_TYPE_PRIORITY[b])[0];

    const uniqueBadges = new Map();

    selectedRecords
        .filter(record => getExamType(record) === selectedCategory)
        .forEach(record => {
            const type = getExamType(record);
            const program = String(record.program || "Not available").trim();
            const semester = String(record.semester || "Not available").trim();

            let section = String(record.section || "Not available").trim();
            if (type === "back") section = "Back Paper";
            if (type === "debarred") section = "Debr. Exam";

            const key = [program, semester, section]
                .map(part => part.toLowerCase())
                .join("|");

            if (!uniqueBadges.has(key)) {
                uniqueBadges.set(key, { program, semester, section });
            }
        });

    uniqueBadges.forEach(details => {
        const element = document.createElement("div");
        element.className = PROGRAM_BADGE_CLASSES[selectedCategory];
        element.textContent =
            `${details.program} | ${details.semester} | ${details.section}`;

        badge.appendChild(element);
    });
}

function createCell(iconClasses, label, value, variant) {
    const cell = document.createElement("div");
    cell.className = `seat-cell ${variant}`;

    const labelRow = document.createElement("span");
    labelRow.className = "cell-label";
    labelRow.append(createIcon(iconClasses), label);

    cell.append(labelRow, createTextElement("strong", value, "cell-value"));

    return cell;
}

function createDetail(iconClasses, label, value, sub = "") {
    const item = document.createElement("div");
    item.className = "detail";

    const iconBox = document.createElement("span");
    iconBox.className = "detail-icon";
    iconBox.appendChild(createIcon(iconClasses));

    const text = document.createElement("div");
    text.className = "detail-text";

    text.append(
        createTextElement("span", label, "detail-label"),
        createTextElement("strong", value, "detail-value")
    );

    if (sub) {
        text.appendChild(createTextElement("span", sub, "detail-sub"));
    }

    item.append(iconBox, text);

    return item;
}

function createExamCard(record, isPast = false) {
    const card = document.createElement("article");
    card.className = isPast
        ? "exam-card ticket is-past"
        : "exam-card ticket is-upcoming";

    const header = document.createElement("div");
    header.className = "exam-card-header";

    const status = document.createElement("span");
    status.className = "status-chip";
    status.append(
        createIcon(isPast ? "fa-solid fa-circle-check" : "fa-solid fa-circle-dot"),
        isPast ? "Completed exam" : "Upcoming exam"
    );

    header.append(
        status,
        createTextElement("span", formatDate(record.examDate), "exam-date")
    );

    const topGrid = document.createElement("div");
    topGrid.className = "exam-grid-top";
    topGrid.append(
        createCell("fa-solid fa-building", "Room", record.roomNo || "N/A", "cell-room"),
        createCell("fa-solid fa-chair", "Seat", record.seatNo || "N/A", "cell-seat")
    );

    const divider = document.createElement("div");
    divider.className = "ticket-divider";
    divider.setAttribute("aria-hidden", "true");

    const bottomGrid = document.createElement("div");
    bottomGrid.className = "exam-grid-bottom";
    bottomGrid.append(
        createDetail("fa-solid fa-book-open", "Course code", record.courseCode || "N/A"),
        createDetail(
            "fa-solid fa-clock",
            "Shift",
            formatShift(record.shift),
            getShiftNumber(record.shift) ? getExamTime(record.shift) : ""
        )
    );

    card.append(header, topGrid, divider, bottomGrid);

    return card;
}

function renderNoUpcomingExamsCard() {
    const wrapper = document.createElement("div");
    wrapper.className = "empty-exam-card";

    const iconBox = document.createElement("div");
    iconBox.className = "empty-icon-box";
    iconBox.appendChild(createIcon("fa-regular fa-calendar-days"));

    wrapper.append(
        iconBox,
        createTextElement("h3", "No Upcoming Examinations"),
        createTextElement(
            "p",
            "No examinations are currently scheduled. Your examination details will appear here once the university publishes the official schedule."
        )
    );

    return wrapper;
}

function syncDashboardUi() {
    if (studentAvatar && studentNameDisplay) {
        const parts = studentNameDisplay.textContent
            .trim()
            .split(/\s+/)
            .filter(Boolean);

        studentAvatar.textContent = parts.length === 0
            ? "?"
            : (
                parts[0][0] +
                (parts.length > 1 ? parts[parts.length - 1][0] : "")
            ).toUpperCase();
    }

    const upcomingTotal =
        upcomingExamContainer?.querySelectorAll(".exam-card").length ?? 0;
    const pastTotal =
        pastExamsContainer?.querySelectorAll(".exam-card").length ?? 0;

    if (upcomingCount) {
        upcomingCount.textContent = String(upcomingTotal);
        upcomingCount.hidden = upcomingTotal === 0;
    }

    if (pastCount) {
        pastCount.textContent = String(pastTotal);
    }
}

function renderExamRecords() {
    const upcomingExams = currentExamRecords
        .filter(record => !isExamPast(record))
        .sort((a, b) =>
            (dateKey(a) || "9999-99-99").localeCompare(dateKey(b) || "9999-99-99") ||
            shiftKey(a).localeCompare(shiftKey(b))
        );

    const pastExams = currentExamRecords
        .filter(isExamPast)
        .sort((a, b) =>
            dateKey(b).localeCompare(dateKey(a)) ||
            shiftKey(a).localeCompare(shiftKey(b))
        );

    upcomingExamContainer?.replaceChildren();
    pastExamsContainer?.replaceChildren();

    if (upcomingExamContainer) {
        if (upcomingExams.length > 0) {
            upcomingExams.forEach(record => {
                upcomingExamContainer.appendChild(createExamCard(record, false));
            });
        } else {
            upcomingExamContainer.appendChild(renderNoUpcomingExamsCard());
        }
    }

    if (togglePastExams) {
        togglePastExams.hidden = pastExams.length === 0;
    }

    if (pastExamsContainer) {
        pastExams.forEach(record => {
            pastExamsContainer.appendChild(createExamCard(record, true));
        });
    }

    setPastExamsOpen(isPastExamsOpen);
    syncDashboardUi();
}

function resetDashboard() {
    if (dashboardView) dashboardView.hidden = true;
    if (searchView) searchView.hidden = false;

    if (admissionInput) admissionInput.value = "";

clearTimeout(greetingTimer);
    currentExamRecords = [];
    upcomingExamContainer?.replaceChildren();
    pastExamsContainer?.replaceChildren();

    if (togglePastExams) togglePastExams.hidden = true;

    if (programBadge) {
        programBadge.replaceChildren();
        programBadge.textContent = "Student Program";
    }

    if (studentNameDisplay) studentNameDisplay.textContent = "";
    if (admissionDisplay) admissionDisplay.textContent = "";

    setPastExamsOpen(false);
    syncDashboardUi();
    showMessage("");

    window.scrollTo({ top: 0, behavior: "smooth" });
    admissionInput?.focus();
}

async function postJson(path, body) {
    const response = await fetch(`${API_BASE_URL}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
    });

    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }

    return response.json();
}

function getVisitorId() {
    const KEY = "seatFinderVisitorId";
    const VALID = /^[A-Za-z0-9-]{8,64}$/;

    try {
        let id = localStorage.getItem(KEY);

        if (!id || !VALID.test(id)) {
            id = generateId();
            localStorage.setItem(KEY, id);
        }

        return id;
    } catch (error) {
        // localStorage blocked (private mode etc.) - keep ID in memory
        if (!memoryVisitorId) memoryVisitorId = generateId();

        return memoryVisitorId;
    }
}

const VISITOR_ID = getVisitorId();

function showVisitorTotal(count) {
    if (!visitorCount) return;

    visitorCount.textContent =
        count != null && Number.isFinite(Number(count))
            ? Number(count).toLocaleString("en-IN")
            : "--";
}

function showOnlineTotal(count) {
    if (!onlineCount) return;

    const valid = count != null && Number.isFinite(Number(count));

    onlineCount.textContent = valid ? String(Number(count)) : "--";

    if (onlineLabel && valid) {
        onlineLabel.textContent =
            Number(count) === 1 ? "student online" : "students online";
    }
}

async function loadVisitorCount() {
    try {
        const response = await fetch(`${API_BASE_URL}/visitors`);

        if (!response.ok) {
            throw new Error("Visitor API unavailable");
        }

        const data = await response.json();

        showVisitorTotal(
            typeof data === "number"
                ? data
                : data.totalVisitors ?? data.visitorCount ?? data.count
        );
    } catch (error) {
        showVisitorTotal(null);
        console.warn("Visitor count unavailable:", error.message);
    }
}

async function registerVisit() {
    try {
        const data = await postJson("/visitors/visit", {
            sessionId: VISITOR_ID
        });

        showVisitorTotal(data.totalVisitors);
    } catch (error) {
        console.warn("Visit registration failed:", error.message);
        await loadVisitorCount();
    }
}

async function sendHeartbeat() {
    if (document.hidden) return;

    try {
        const data = await postJson("/visitors/online", {
            sessionId: VISITOR_ID
        });

        showOnlineTotal(data.studentsOnline);
    } catch (error) {
        showOnlineTotal(null);
        console.warn("Online heartbeat failed:", error.message);
    }
}

function leaveSite() {
    try {
        navigator.sendBeacon(
            `${API_BASE_URL}/visitors/offline`,
            new Blob(
                [JSON.stringify({ sessionId: VISITOR_ID })],
                { type: "application/json" }
            )
        );
    } catch (error) {
    }
}

function startTracking() {
    registerVisit();
    sendHeartbeat();

    setInterval(sendHeartbeat, HEARTBEAT_MS);

    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) sendHeartbeat();
    });

    window.addEventListener("pageshow", event => {
        if (event.persisted) sendHeartbeat();
    });

    window.addEventListener("pagehide", leaveSite);
}

function setPastExamsOpen(open) {
    isPastExamsOpen = open;

    if (pastExamsContainer) {
        pastExamsContainer.hidden = !open;
    }

    if (togglePastExams) {
        togglePastExams.setAttribute("aria-expanded", String(open));
    }
}

togglePastExams?.addEventListener("click", () => {
    setPastExamsOpen(!isPastExamsOpen);
});

// Re-check every 30s so an exam moves to "past" when its shift ends
setInterval(() => {
    if (dashboardView && !dashboardView.hidden && currentExamRecords.length > 0) {
        renderExamRecords();
    }
}, 30000);

function getSearchErrorMessage(status) {
    switch (status) {
        case 404:
            return "No examination records found for this admission number. Please check and try again.";
        case 400:
            return "Please enter a valid admission number.";
        case 429:
            return "Too many search attempts. Please wait a moment and try again.";
        default:
            return "We're temporarily unable to process your request. Please try again shortly.";
    }
}

function showStudentDashboard(records, searchedAdmissionNo) {
    const currentRecord =
        records.find(record => !isDebarredRecord(record)) || records[0];

    if (studentNameDisplay) {
        studentNameDisplay.textContent =
            currentRecord.studentName || "Student Details";
    }

    if (admissionDisplay) {
        admissionDisplay.textContent =
            currentRecord.admissionNo || searchedAdmissionNo;
    }

    updateProgramBadge(currentRecord, records);

    currentExamRecords = records;
    renderExamRecords();

    if (searchView) searchView.hidden = true;
    if (dashboardView) dashboardView.hidden = false;

    syncDashboardUi();
    showMessage("");

    window.scrollTo({ top: 0, behavior: "smooth" });
    scheduleExamGreeting();
}

async function handleSearch(event) {
    event.preventDefault();

    if (searchButton.disabled) return;

    const admissionNo = admissionInput.value.trim();

    if (!admissionNo) {
        showMessage("Please enter your admission number.", "error");
        admissionInput.focus();
        return;
    }

    setPastExamsOpen(false);

    searchButton.disabled = true;
    searchButton.innerHTML =
        '<i class="fa-solid fa-spinner fa-spin"></i> <span>Searching...</span>';

    showMessage("Searching for your examination details...", "info");

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), SEARCH_TIMEOUT_MS);

    try {
        const response = await fetch(
            `${API_BASE_URL}/exam-seats?admissionNo=${encodeURIComponent(admissionNo)}`,
            { signal: controller.signal }
        );

        if (!response.ok) {
            throw new Error(getSearchErrorMessage(response.status));
        }

        const records = await response.json();

        if (!Array.isArray(records) || records.length === 0) {
            showMessage(
                "No examination records found. Please check your admission number.",
                "error"
            );
            return;
        }

        showStudentDashboard(records, admissionNo);

    } catch (error) {
        console.error("Search error:", error);

        if (error.name === "AbortError") {
            showMessage(
                "Your request is taking longer than expected. Please check your internet connection and try again.",
                "error"
            );
        } else if (error instanceof TypeError) {
            showMessage(
                "Unable to complete your search. Please check your internet connection and try again.",
                "error"
            );
        } else {
            showMessage(
                error.message || "Something went wrong. Please try again.",
                "error"
            );
        }

    } finally {
        clearTimeout(timeoutId);

        searchButton.disabled = false;
        searchButton.innerHTML =
            '<i class="fa-solid fa-magnifying-glass"></i> <span>Find My Seat</span>';
    }
}

searchForm?.addEventListener("submit", handleSearch);
searchAgainBtn?.addEventListener("click", resetDashboard);

function setupDialog({ dialog, openButton, closeButtons = [], onOpen }) {
    if (!dialog) return;

    openButton?.addEventListener("click", () => {
        dialog.showModal();
        onOpen?.();
    });

    closeButtons.forEach(button => {
        button?.addEventListener("click", () => dialog.close());
    });

    dialog.addEventListener("click", event => {
        if (event.target === dialog) dialog.close();
    });
}

setupDialog({
    dialog: document.getElementById("disclaimerDialog"),
    openButton: document.getElementById("disclaimerButton"),
    closeButtons: [
        document.getElementById("closeDisclaimer"),
        document.getElementById("okDisclaimer")
    ]
});

(() => {
    const dialog = document.getElementById("termsDialog");
    const scrollBox = dialog?.querySelector(".terms-scroll");

    setupDialog({
        dialog,
        openButton: document.getElementById("termsButton"),
        closeButtons: [
            document.getElementById("closeTerms"),
            document.getElementById("okTerms")
        ],
        onOpen: () => {
            if (scrollBox) scrollBox.scrollTop = 0;
        }
    });
})();

function showExamGreeting() {
    if (!greetingDialog) {
        const style = document.createElement("style");

        style.textContent = `
            #examGreetingDialog {
                --eg-well: #e3ebf7;
                --eg-text: #0f172a;
                --eg-accent: #0284c7;
                --eg-inset: inset 5px 5px 11px rgba(163, 177, 206, 0.58), inset -5px -5px 11px #ffffff;

                position: relative;
                width: min(92vw, 390px);
                margin: auto;
                padding: 28px 24px 24px;
                border: 1px solid rgba(255, 255, 255, 0.9);
                border-radius: 26px;
                text-align: center;
                color: var(--eg-text);
                font-family: var(--font-ui, "Inter", system-ui, sans-serif);
                background: linear-gradient(145deg, #f8fbff 0%, #eaf0fa 100%);
                box-shadow:
                    0 28px 70px rgba(4, 7, 18, 0.78),
                    inset 2px 2px 3px #ffffff,
                    inset -2px -2px 4px rgba(163, 177, 206, 0.42),
                    0 0 36px -8px rgba(var(--primary-rgb, 99, 102, 241), 0.35);
                overflow: hidden;
            }

            #examGreetingDialog[open] {
                animation: egCardIn 0.36s cubic-bezier(0.22, 1, 0.36, 1) both;
            }

            #examGreetingDialog::backdrop {
                background: var(--overlay, rgba(5, 8, 20, 0.78));
                backdrop-filter: blur(8px);
                animation: egBackdropIn 0.25s ease both;
            }

            @keyframes egCardIn {
                from {
                    opacity: 0;
                    transform: translateY(18px) scale(0.95);
                }
                to {
                    opacity: 1;
                    transform: translateY(0) scale(1);
                }
            }

            @keyframes egBackdropIn {
                from { opacity: 0; }
                to { opacity: 1; }
            }

            #examGreetingDialog .greeting-rain {
                position: absolute;
                inset: 0;
                overflow: hidden;
                pointer-events: none;
                z-index: 0;
            }

            #examGreetingDialog .greeting-rain-bubble {
                position: absolute;
                top: -36px;
                left: var(--x, 50%);
                width: var(--size, 22px);
                height: var(--size, 22px);
                display: grid;
                place-items: center;
                border-radius: 50%;
                font-size: calc(var(--size, 22px) * 0.56);
                line-height: 1;
                background: radial-gradient(circle at 30% 28%, #ffffff 0%, #e0f2fe 62%, #bae6fd 100%);
                border: 1px solid rgba(255, 255, 255, 0.9);
                box-shadow:
                    0 4px 10px rgba(2, 132, 199, 0.16),
                    inset 1px 1px 2px rgba(255, 255, 255, 0.9);
                opacity: 0;
                animation: egEmojiRain var(--dur, 4.4s) linear var(--delay, 0s) infinite;
            }

            @keyframes egEmojiRain {
                0% {
                    opacity: 0;
                    transform: translate3d(0, -16px, 0) scale(0.75) rotate(-8deg);
                }
                14% {
                    opacity: 0.92;
                }
                50% {
                    transform: translate3d(var(--drift, 10px), 165px, 0) scale(1) rotate(8deg);
                }
                86% {
                    opacity: 0.85;
                }
                100% {
                    opacity: 0;
                    transform: translate3d(calc(var(--drift, 10px) * -0.5), 360px, 0) scale(0.85) rotate(-6deg);
                }
            }

            #examGreetingDialog > :not(.greeting-rain) {
                position: relative;
                z-index: 1;
            }

            #examGreetingDialog .greeting-emoji-wrap {
                width: 68px;
                height: 68px;
                margin: 0 auto 18px;
                display: grid;
                place-items: center;
                border-radius: 22px;
                font-size: 36px;
                line-height: 1;
                background: var(--grad, linear-gradient(135deg, #6366f1 0%, #3b9cf2 55%, #22d3ee 100%));
                box-shadow:
                    0 10px 24px rgba(99, 102, 241, 0.38),
                    0 0 0 5px rgba(255, 255, 255, 0.75),
                    inset 0 1px 1px rgba(255, 255, 255, 0.45);
                animation: egEmojiPop 0.5s cubic-bezier(0.2, 1.5, 0.4, 1) both;
            }

            #examGreetingDialog .greeting-emoji-wrap::after {
                content: "";
                position: absolute;
                inset: -5px;
                border-radius: 27px;
                border: 1.5px solid rgba(2, 132, 199, 0.45);
                animation: egRing 2s ease-out infinite;
                pointer-events: none;
            }

            @keyframes egEmojiPop {
                from {
                    transform: scale(0.65);
                    opacity: 0;
                }
                to {
                    transform: scale(1);
                    opacity: 1;
                }
            }

            @keyframes egRing {
                from {
                    transform: scale(1);
                    opacity: 0.7;
                }
                to {
                    transform: scale(1.28);
                    opacity: 0;
                }
            }

            #examGreetingDialog .greeting-box {
                margin: 0 0 12px;
                padding: 20px 18px;
                border-radius: 22px;
                background: var(--eg-well);
                box-shadow: var(--eg-inset);
            }

            #examGreetingDialog h2 {
                margin: 0;
                font-family: var(--font-head, "Space Grotesk", "Inter", sans-serif);
                font-size: clamp(18.5px, 4.8vw, 21.5px);
                font-weight: 700;
                line-height: 1.3;
                letter-spacing: -0.02em;
                color: var(--eg-text);
            }

            #examGreetingDialog .greeting-author {
                margin: 0 4px 20px;
                padding: 0;
                border: none;
                background: none;
                box-shadow: none;
                text-align: right;
                font-family: Georgia, "Times New Roman", serif;
                font-style: italic;
                font-size: 15px;
                font-weight: 600;
                letter-spacing: 0.02em;
                color: var(--eg-accent);
            }

            #examGreetingDialog .greeting-btn {
                position: relative;
                overflow: hidden;
                width: 100%;
                height: 48px;
                border: none;
                border-radius: 16px;
                font-family: var(--font-head, "Space Grotesk", sans-serif);
                font-size: 14.5px;
                font-weight: 700;
                letter-spacing: 0.01em;
                color: #fff;
                background: var(--grad, linear-gradient(135deg, #6366f1 0%, #3b9cf2 55%, #22d3ee 100%));
                box-shadow:
                    0 10px 24px rgba(99, 102, 241, 0.36),
                    inset 0 1px 1px rgba(255, 255, 255, 0.45);
                cursor: pointer;
                transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.28s ease;
            }

            #examGreetingDialog .greeting-btn::after {
                content: "";
                position: absolute;
                inset: 0;
                background: linear-gradient(110deg, transparent 28%, rgba(255, 255, 255, 0.38) 50%, transparent 72%);
                transform: translateX(-135%);
            }

            #examGreetingDialog .greeting-btn:active {
                transform: scale(0.97) translateY(1px);
            }

            @media (hover: hover) {
                #examGreetingDialog .greeting-btn:hover {
                    transform: translateY(-2px);
                    box-shadow:
                        0 14px 28px rgba(99, 102, 241, 0.48),
                        0 0 22px rgba(34, 211, 238, 0.28),
                        inset 0 1px 1px rgba(255, 255, 255, 0.5);
                }

                #examGreetingDialog .greeting-btn:hover::after {
                    transform: translateX(135%);
                    transition: transform 0.65s ease;
                }
            }

            @media (max-width: 480px) {
                #examGreetingDialog {
                    width: calc(100vw - 24px);
                    padding: 24px 18px 20px;
                    border-radius: 22px;
                }

                #examGreetingDialog .greeting-rain-bubble {
                    --size: 18px;
                }

                #examGreetingDialog .greeting-emoji-wrap {
                    width: 60px;
                    height: 60px;
                    border-radius: 20px;
                    font-size: 31px;
                    margin-bottom: 14px;
                }

                #examGreetingDialog .greeting-box {
                    padding: 16px 14px;
                    border-radius: 18px;
                }

                #examGreetingDialog .greeting-author {
                    margin-bottom: 18px;
                    font-size: 14px;
                }

                #examGreetingDialog .greeting-btn {
                    height: 46px;
                    border-radius: 14px;
                }
            }

            @media (prefers-reduced-motion: reduce) {
                #examGreetingDialog[open],
                #examGreetingDialog::backdrop,
                #examGreetingDialog .greeting-rain-bubble,
                #examGreetingDialog .greeting-emoji-wrap,
                #examGreetingDialog .greeting-emoji-wrap::after {
                    animation: none !important;
                }
            }
        `;

        document.head.appendChild(style);

        const rainDrops = [
            { emoji: "😊", x: "7%",  size: "20px", dur: "4.2s", delay: "0s",    drift: "10px" },
            { emoji: "🙂", x: "19%", size: "16px", dur: "4.9s", delay: "-1.4s", drift: "-9px" },
            { emoji: "✨", x: "31%", size: "18px", dur: "3.9s", delay: "-2.6s", drift: "8px"  },
            { emoji: "😊", x: "45%", size: "22px", dur: "5.2s", delay: "-0.8s", drift: "-11px" },
            { emoji: "🙂", x: "59%", size: "17px", dur: "4.5s", delay: "-3.1s", drift: "12px" },
            { emoji: "💫", x: "72%", size: "18px", dur: "4.1s", delay: "-1.9s", drift: "-8px" },
            { emoji: "😊", x: "84%", size: "21px", dur: "4.8s", delay: "-2.2s", drift: "9px"  },
            { emoji: "🙂", x: "93%", size: "16px", dur: "4.4s", delay: "-3.7s", drift: "-10px" }
        ];

        const rainHtml = rainDrops
            .map(
                d => `<span class="greeting-rain-bubble" style="--x:${d.x};--size:${d.size};--dur:${d.dur};--delay:${d.delay};--drift:${d.drift};">${d.emoji}</span>`
            )
            .join("");

        greetingDialog = document.createElement("dialog");
        greetingDialog.id = "examGreetingDialog";

        greetingDialog.innerHTML = `
            <div class="greeting-rain" aria-hidden="true">${rainHtml}</div>
            <div class="greeting-emoji-wrap" aria-hidden="true">😊</div>
            <div class="greeting-box">
                <h2>All the best for your upcoming exam!</h2>
            </div>
            <p class="greeting-author">— Akash</p>
            <button type="button" class="greeting-btn">Thank You</button>
        `;

        greetingDialog.querySelector(".greeting-btn").addEventListener("click", () => {
            greetingDialog.close();
        });

        // The popup can only be closed using the Thank You button.
        greetingDialog.addEventListener("cancel", event => {
            event.preventDefault();
        });

        document.body.appendChild(greetingDialog);
    }

    if (!greetingDialog.open) {
        greetingDialog.showModal();
    }
}

function scheduleExamGreeting() {
    clearTimeout(greetingTimer);

    const hasUpcomingExam = currentExamRecords.some(
        record => !isExamPast(record)
    );

    if (!hasUpcomingExam) return;

    greetingTimer = setTimeout(() => {
        const dashboardVisible = dashboardView && !dashboardView.hidden;
        const stillHasUpcomingExam = currentExamRecords.some(
            record => !isExamPast(record)
        );

        if (dashboardVisible && stillHasUpcomingExam) {
            showExamGreeting();
        }
    }, 2000);
}

(() => {
    "use strict";

    const modal = document.getElementById("fbModal");
    const openBtn = document.getElementById("openFeedback");
    const closeBtn = document.getElementById("fbClose");
    const doneBtn = document.getElementById("fbDone");

    const form = document.getElementById("fbForm");
    const formView = document.getElementById("fbFormView");
    const successView = document.getElementById("fbSuccessView");

    const stars = document.querySelectorAll("#fbStars .star-btn");
    const ratingInput = document.getElementById("fbRating");
    const ratingLabel = document.getElementById("fbRatingLabel");

    const accuracyButtons = document.querySelectorAll("#fbModal .acc-btn");
    const accurateInput = document.getElementById("fbAccurate");
    const accuracyHint = document.getElementById("fbAccHint");

    const issueFields = document.getElementById("fbIssueFields");
    const issueChips = document.querySelectorAll("#fbIssueChips .issue-chip");
    const issueTypeInput = document.getElementById("fbIssueType");
    const emailInput = document.getElementById("fbEmail");
    const fbAdmissionInput = document.getElementById("fbAdmission");

    const commentInput = document.getElementById("fbComment");
    const nameInput = document.getElementById("fbName");
    const nameLabel = document.getElementById("fbNameLabel");
    const websiteInput = document.getElementById("fbWebsite"); // honeypot
    const errorMessage = document.getElementById("fbError");

    const submitButton = form?.querySelector(".feedback-submit");

    if (
        !modal || !openBtn || !closeBtn || !form ||
        !formView || !successView || !ratingInput ||
        !accurateInput || !submitButton
    ) {
        console.error("Feedback form: required HTML elements are missing.");
        return;
    }

    const RATING_TEXT = {
        1: "Very Poor",
        2: "Poor",
        3: "Average",
        4: "Good",
        5: "Excellent"
    };

    const COMMENT_PLACEHOLDER_DEFAULT = "Share your suggestions...";
    const COMMENT_PLACEHOLDER_ISSUE =
        "Describe what was wrong, e.g. the room shown was different from the room you were told to go to";
    const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

    let lastFocusedElement = null;

    function showError(text = "") {
        if (errorMessage) errorMessage.textContent = text;
    }

    function animateElement(element) {
        element.classList.remove("pop");
        void element.offsetWidth; // restart the CSS animation
        element.classList.add("pop");
    }

    function getSearchContext() {
        const records = Array.isArray(currentExamRecords) ? currentExamRecords : [];
        const displayed = admissionDisplay?.textContent?.trim() || "";

        // Ignore the "--" placeholder when nothing has been searched yet
        const searchedAdmissionNo =
            records[0]?.admissionNo ||
            (/^[-\u2013\u2014\s]*$/.test(displayed) ? "" : displayed);

        const examDetails = records
            .map(record => [
                normalizeDate(record.examDate) || "no-date",
                `Shift ${getShiftNumber(record.shift) || record.shift || "?"}`,
                `Room ${record.roomNo || "?"}`,
                `Seat ${record.seatNo || "?"}`,
                record.courseCode || "?"
            ].join(" | "))
            .join("; ")
            .slice(0, 1000);

        return { searchedAdmissionNo, examDetails };
    }

    function updateStars(rating, className) {
        stars.forEach(star => {
            star.classList.toggle(className, Number(star.dataset.value) <= rating);
        });
    }

    function setRating(rating) {
        ratingInput.value = String(rating);
        updateStars(rating, "active");

        if (ratingLabel) {
            ratingLabel.textContent = RATING_TEXT[rating];
            animateElement(ratingLabel);
        }

        stars.forEach(star => {
            if (Number(star.dataset.value) <= rating) {
                animateElement(star);
            } else {
                star.classList.remove("pop");
            }
        });

        showError();
    }

    stars.forEach(star => {
        const rating = Number(star.dataset.value);

        star.addEventListener("click", () => setRating(rating));
        star.addEventListener("mouseenter", () => updateStars(rating, "hover"));
        star.addEventListener("mouseleave", () => updateStars(0, "hover"));
        star.addEventListener("focus", () => updateStars(rating, "hover"));
        star.addEventListener("blur", () => updateStars(0, "hover"));
    });

    function setIssueType(value) {
        if (issueTypeInput) issueTypeInput.value = value;

        issueChips.forEach(chip => {
            const selected = chip.dataset.value === value;
            chip.classList.toggle("selected", selected);
            chip.setAttribute("aria-pressed", String(selected));
        });

        showError();
    }

    issueChips.forEach(chip => {
        chip.addEventListener("click", () => setIssueType(chip.dataset.value));
    });

    function clearIssueFields() {
        setIssueType("");
        if (emailInput) emailInput.value = "";
        if (fbAdmissionInput) fbAdmissionInput.value = "";
    }

    function setAccuracy(value) {
        const isNo = value === "no";

        accurateInput.value = value;

        accuracyButtons.forEach(button => {
            const selected = button.dataset.value === value;

            button.classList.toggle("selected", selected);
            button.setAttribute("aria-pressed", String(selected));

            if (selected) {
                animateElement(button);
            } else {
                button.classList.remove("pop");
            }
        });

        accuracyHint?.classList.toggle("show", isNo);

        if (issueFields) issueFields.hidden = !isNo;

        if (nameLabel) {
            nameLabel.innerHTML = isNo
                ? 'NAME <span class="required-star">*</span>'
                : "NAME (OPTIONAL)";
        }

        if (nameInput) {
            nameInput.placeholder = isNo ? "Your full name" : "e.g. Your name";
        }

        if (commentInput) {
            commentInput.placeholder = isNo
                ? COMMENT_PLACEHOLDER_ISSUE
                : COMMENT_PLACEHOLDER_DEFAULT;
        }

        if (isNo) {
            // Prefill from the last search; the student can still edit it
            if (fbAdmissionInput && !fbAdmissionInput.value.trim()) {
                fbAdmissionInput.value = getSearchContext().searchedAdmissionNo;
            }
        } else {
            clearIssueFields();
        }

        showError();
    }

    accuracyButtons.forEach(button => {
        button.addEventListener("click", () => setAccuracy(button.dataset.value));
    });

    function resetFeedbackForm() {
        form.reset();

        ratingInput.value = "";
        accurateInput.value = "";

        updateStars(0, "active");
        updateStars(0, "hover");
        stars.forEach(star => star.classList.remove("pop"));

        accuracyButtons.forEach(button => {
            button.classList.remove("selected", "pop");
            button.setAttribute("aria-pressed", "false");
        });

        if (ratingLabel) ratingLabel.textContent = "Select rating";
        accuracyHint?.classList.remove("show");

        clearIssueFields();
        if (issueFields) issueFields.hidden = true;

        if (nameLabel) nameLabel.textContent = "NAME (OPTIONAL)";
        if (nameInput) nameInput.placeholder = "e.g. Your name";
        if (commentInput) commentInput.placeholder = COMMENT_PLACEHOLDER_DEFAULT;

        showError();
    }

    function openModal(event) {
        event.preventDefault();

        resetFeedbackForm();

        formView.hidden = false;
        successView.hidden = true;

        lastFocusedElement = document.activeElement;

        modal.classList.add("show");
        modal.setAttribute("aria-hidden", "false");
        document.body.style.overflow = "hidden";

        closeBtn.focus();
    }

    function closeModal() {
        modal.classList.remove("show");
        modal.setAttribute("aria-hidden", "true");
        document.body.style.overflow = "";

        lastFocusedElement?.focus();

        // Wait for the fade-out before resetting
        setTimeout(() => {
            formView.hidden = false;
            successView.hidden = true;
            resetFeedbackForm();
        }, 250);
    }

    openBtn.addEventListener("click", openModal);
    closeBtn.addEventListener("click", closeModal);
    doneBtn?.addEventListener("click", closeModal);

    modal.addEventListener("click", event => {
        if (event.target === modal) closeModal();
    });

    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && modal.classList.contains("show")) {
            closeModal();
        }
    });

    function validateForm(data) {
        if (data.rating < 1 || data.rating > 5) {
            return { message: "Please select a star rating." };
        }

        if (!data.accurate) {
            return { message: "Please select Yes or No." };
        }

        if (data.isIssue) {
            if (!data.issueType) {
                return { message: "Please select what was wrong." };
            }
            if (!data.name) {
                return { message: "Please enter your name.", focus: nameInput };
            }
            if (!data.email) {
                return { message: "Please enter your email.", focus: emailInput };
            }
            if (!EMAIL_PATTERN.test(data.email)) {
                return { message: "Please enter a valid email address.", focus: emailInput };
            }
            if (!data.admissionNo) {
                return { message: "Please enter your admission number.", focus: fbAdmissionInput };
            }
        }

        if (!data.comment) {
            return {
                message: data.isIssue
                    ? "Please describe the seating issue."
                    : "Please enter your feedback.",
                focus: commentInput
            };
        }

        return null;
    }

    function buildPayload(data) {
        const payload = {
            rating: data.rating,
            comment: data.comment,
            name: data.name || null,
            website: data.website,
            detailsAccurate: !data.isIssue
        };

        if (data.isIssue) {
            const context = getSearchContext();

            payload.issueType = data.issueType;
            payload.email = data.email;
            payload.admissionNo = data.admissionNo;
            payload.searchedAdmissionNo = context.searchedAdmissionNo || null;
            payload.examDetails = context.examDetails || null;
        }

        return payload;
    }

    form.addEventListener("submit", async event => {
        event.preventDefault();

        if (submitButton.disabled) return;

        const accurate = accurateInput.value;

        const data = {
            rating: Number(ratingInput.value),
            accurate,
            isIssue: accurate === "no",
            comment: commentInput?.value.trim() || "",
            name: nameInput?.value.trim() || "",
            website: websiteInput?.value.trim() || "",
            issueType: issueTypeInput?.value || "",
            email: emailInput?.value.trim() || "",
            admissionNo: fbAdmissionInput?.value.trim() || ""
        };

        const problem = validateForm(data);

        if (problem) {
            showError(problem.message);
            problem.focus?.focus();
            return;
        }

        const buttonText = submitButton.querySelector("span");
        const originalText = buttonText?.textContent || "Submit Feedback";

        submitButton.disabled = true;
        submitButton.classList.add("is-loading");
        if (buttonText) buttonText.textContent = "Submitting...";

        showError();

        try {
            const response = await fetch(`${API_BASE_URL}/feedback`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(buildPayload(data))
            });

            if (!response.ok) {
                const serverMessage = await response.text();
                throw new Error(serverMessage || `Server error: ${response.status}`);
            }
            const result = await response.json().catch(() => ({}));
                        saveReplyToken(result.replyToken);

            formView.hidden = true;
            successView.hidden = false;

        } catch (error) {
            console.error("Feedback submission failed:", error);
            showError("Unable to submit feedback. Please try again.");

        } finally {
            submitButton.disabled = false;
            submitButton.classList.remove("is-loading");
            if (buttonText) buttonText.textContent = originalText;
        }
    });
})();

(() => {
    const badge = document.getElementById("programBadge");
    const MIN_FONT_SIZE = 8;

    if (!badge) return;

    function fitProgramBadges() {
        // Dashboard is hidden, so width cannot be measured yet
        if (!badge.parentElement?.clientWidth) return;

        badge.querySelectorAll(
            ".regular-program-details, .back-program-details, .debarred-program-details"
        ).forEach(element => {
            element.style.fontSize = "";

            let size = parseFloat(getComputedStyle(element).fontSize);

            while (element.scrollWidth > element.clientWidth && size > MIN_FONT_SIZE) {
                size -= 0.5;
                element.style.fontSize = `${size}px`;
            }
        });
    }

    new MutationObserver(fitProgramBadges)
        .observe(badge, { childList: true });

    if (dashboardView) {
        new MutationObserver(fitProgramBadges)
            .observe(dashboardView, { attributes: true, attributeFilter: ["hidden"] });
    }

    window.addEventListener("resize", fitProgramBadges);
    document.fonts?.ready.then(fitProgramBadges);
})();

const REPLY_KEY = "seatFinderReplyTokens";
const replyDialog = document.getElementById("replyDialog");
const replyChat = replyDialog?.querySelector(".reply-chat");
const replyText = document.getElementById("replyText");
const replyComment = document.getElementById("replyComment");
const replyUserRow = document.getElementById("replyUserRow");
const replyUserTime = document.getElementById("replyUserTime");
const replyAdminTime = document.getElementById("replyAdminTime");

let activeReplyToken = null;
let isCheckingReplies = false;

function getReplyTokens() {
    try {
        const list = JSON.parse(localStorage.getItem(REPLY_KEY) || "[]");
        return Array.isArray(list) ? list.filter((t) => typeof t === "string" && t.trim()) : [];
    } catch {
        return [];
    }
}

function setReplyTokens(list) {
    try {
        localStorage.setItem(REPLY_KEY, JSON.stringify(list.slice(-5)));
    } catch {
        // Ignore storage quota / private-mode errors
    }
}

function saveReplyToken(token) {
    if (!token || typeof token !== "string") return;
    setReplyTokens([...getReplyTokens().filter((t) => t !== token), token]);
}

function removeReplyToken(token) {
    setReplyTokens(getReplyTokens().filter((t) => t !== token));
}

function formatReplyTime(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString(undefined, {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit"
    });
}

function openReplyDialog(token, data) {
    const comment = (data.comment || "").trim();
    const reply = (data.reply || "").trim();
    if (!reply) return false;

    replyComment.textContent = comment;
    replyUserRow.hidden = !comment;
    replyText.textContent = reply;

    if (replyUserTime) replyUserTime.textContent = formatReplyTime(data.createdAt || data.commentedAt);
    if (replyAdminTime) replyAdminTime.textContent = formatReplyTime(data.repliedAt || data.updatedAt);

    if (replyChat) replyChat.scrollTop = 0;

    activeReplyToken = token;
    replyDialog.showModal();
    return true;
}

async function checkForReplies() {
    if (!replyDialog || replyDialog.open || isCheckingReplies) return;
    isCheckingReplies = true;

    try {
        for (const token of getReplyTokens()) {
            try {
                const response = await fetch(`${API_BASE_URL}/feedback/reply`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ token })
                });

                if (response.status === 404 || response.status === 410) {
                    removeReplyToken(token);
                    continue;
                }

                if (!response.ok) continue;

                const data = await response.json();
                if (openReplyDialog(token, data)) return;
            } catch {
                // Network error: stop polling remaining tokens this cycle
                return;
            }
        }
    } finally {
        isCheckingReplies = false;
    }
}

function closeReplyDialog() {
    if (replyDialog?.open) replyDialog.close();
}

document.getElementById("replyClose")?.addEventListener("click", closeReplyDialog);
document.getElementById("replyCloseIcon")?.addEventListener("click", closeReplyDialog);

// Close when clicking the blurred backdrop outside .reply-card
replyDialog?.addEventListener("click", (event) => {
    if (event.target === replyDialog) closeReplyDialog();
});

replyDialog?.addEventListener("close", () => {
    if (!activeReplyToken) return;

    const token = activeReplyToken;
    activeReplyToken = null;
    removeReplyToken(token);

    fetch(`${API_BASE_URL}/feedback/reply/seen`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
        keepalive: true
    }).catch(() => {});

    // Wait for the close transition to finish before showing the next queued reply
    if (getReplyTokens().length > 0) {
        setTimeout(checkForReplies, 220);
    }
});

checkForReplies();

loadVisitorCount();
startTracking();
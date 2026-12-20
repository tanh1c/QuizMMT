// Quiz Application Logic
const state = {
    allQuestions: [],
    selectedQuestions: [],
    currentQuestionIndex: 0,
    navPage: 0,
    pageSize: 40,
    userAnswers: {},
    flaggedQuestions: new Set(),
    reviewMode: false,
    fromMistakes: false,
    mistakeSnapshotReview: false,
    checkedQuestions: new Set(), // Questions where the user clicked "Check Answer"
    activeQuizId: null, // Track current quiz type
    timer: null,
    timeRemaining: 0,
    elapsedTime: 0,
    chapters: [],
    config: {
        shuffleQuestions: true,
        shuffleAnswers: true,
        instantFeedback: true,
        timeLimit: 0, // 0 = unlimited
    }
};

// DOM Elements
const homeScreen = document.getElementById('home-screen');
const quizScreen = document.getElementById('quiz-screen');
const resultScreen = document.getElementById('result-screen');
const startBtn = document.getElementById('start-btn');
const nextBtn = document.getElementById('next-btn');
const prevBtn = document.getElementById('prev-btn');
const submitBtn = document.getElementById('submit-btn');

// Persistent question data is isolated from localStorage (history/progress).
// Bump this version when releasing question-bank changes; TTL also refreshes
// content changed independently of an app release.
const QUESTION_CACHE_NAME = 'quizmmt-questions-20261220-v1';
const QUESTION_CACHE_TTL = 60 * 60 * 1000;
const questionMemoryCache = new Map();

async function openQuestionCache() {
    try {
        if (!window.caches) return null;
        const cache = await caches.open(QUESTION_CACHE_NAME);
        // Only delete question caches owned by this app.
        caches.keys().then(keys => Promise.all(keys
            .filter(k => k.startsWith('quizmmt-questions-') && k !== QUESTION_CACHE_NAME)
            .map(k => caches.delete(k)))).catch(() => {});
        return cache;
    } catch (e) {
        return null; // Private browsing / unsupported storage: network fallback.
    }
}

function validQuestionData(data) {
    return Array.isArray(data?.quiz?.questions) && data.quiz.questions.length > 0
        && data.quiz.questions.every(q => typeof q.question_text === 'string'
            && Array.isArray(q.options));
}

async function loadQuestionFile(file, cache) {
    if (questionMemoryCache.has(file)) return questionMemoryCache.get(file);
    let stale = null;
    const key = new URL(file, document.baseURI).href;
    if (cache) {
        try {
            const stored = await cache.match(key);
            if (stored) {
                const entry = await stored.json();
                if (validQuestionData(entry.data)) {
                    stale = entry.data;
                    if (Date.now() - entry.savedAt < QUESTION_CACHE_TTL) {
                        questionMemoryCache.set(file, stale);
                        return stale;
                    }
                }
            }
        } catch (e) {
            // Corrupt or unavailable cache must not prevent network loading.
        }
    }

    try {
        const response = await fetch(key, { cache: 'no-cache' });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const data = await response.json();
        if (!validQuestionData(data)) throw new Error('Invalid quiz data');
        questionMemoryCache.set(file, data);
        if (cache) {
            try {
                await cache.put(key, new Response(JSON.stringify({
                    savedAt: Date.now(), data
                }), { headers: { 'Content-Type': 'application/json' } }));
            } catch (e) { /* storage full or restricted: memory still works */ }
        }
        return data;
    } catch (e) {
        if (stale) {
            questionMemoryCache.set(file, stale);
            return stale; // e.g. an offline revisit after TTL expires.
        }
        throw e;
    }
}

// Initialize once per page load; screen transitions never call init again.
async function init() {
    const categories = {
        tthcm: {
            containerId: 'chapter-list-tthcm',
            chapters: [
                { id: 'tthcm_de_09', name: '★ Đề 09 – Sát bài giảng & Notes: Trọng tâm', file: 'Question/TuTuongHoChiMinh/de_09.json' },
                { id: 'tthcm_de_10', name: '★ Đề 10 – Sát bài giảng & Notes: Vận dụng', file: 'Question/TuTuongHoChiMinh/de_10.json' },
                { id: 'tthcm_de_11', name: 'Đề 11 – Đề thi thật HK222 (3576)', file: 'Question/TuTuongHoChiMinh/de_11.json' },
                { id: 'tthcm_de_01', name: 'Đề 01 – Tổng hợp trọng tâm', file: 'Question/TuTuongHoChiMinh/de_01.json' },
                { id: 'tthcm_de_02', name: 'Đề 02 – Phân biệt khái niệm', file: 'Question/TuTuongHoChiMinh/de_02.json' },
                { id: 'tthcm_de_03', name: 'Đề 03 – Vận dụng và tổng hợp', file: 'Question/TuTuongHoChiMinh/de_03.json' },
                { id: 'tthcm_de_04', name: 'Đề 04 – Nâng cao, sát đề cũ', file: 'Question/TuTuongHoChiMinh/de_04.json' },
                { id: 'tthcm_de_05', name: 'Đề 05 – Mô phỏng HK222 (3576)', file: 'Question/TuTuongHoChiMinh/de_05.json' },
                { id: 'tthcm_de_06', name: 'Đề 06 – Mô phỏng HK231 (4858)', file: 'Question/TuTuongHoChiMinh/de_06.json' },
                { id: 'tthcm_de_07', name: 'Đề 07 – Mô phỏng HK232 (4858)', file: 'Question/TuTuongHoChiMinh/de_07.json' },
                { id: 'tthcm_de_08', name: 'Đề 08 – Mô phỏng HK241 + trọng tâm', file: 'Question/TuTuongHoChiMinh/de_08.json' }
            ]
        },
        mmt: {
            containerId: 'chapter-list-mmt',
            chapters: [
                { id: 'chap1', name: 'Chương 1', file: 'Question/MangMayTinh/chap1.json' },
                { id: 'chap2', name: 'Chương 2', file: 'Question/MangMayTinh/chap2.json' },
                { id: 'chap3', name: 'Chương 3', file: 'Question/MangMayTinh/chap3.json' },
                { id: 'chap4,5', name: 'Chương 4 & 5', file: 'Question/MangMayTinh/chap4,5.json' },
                { id: 'chap6,7,8', name: 'Chương 6, 7 & 8', file: 'Question/MangMayTinh/chap6,7,8.json' }
            ]
        },
        cnxh: {
            containerId: 'chapter-list-cnxh',
            chapters: [
                { id: 'Chuong2_p1', name: 'Chương 2 (P1)', file: 'Question/ChuNghiaXaHoi/Chuong2_p1.json' },
                { id: 'Chuong2_p2', name: 'Chương 2 (P2)', file: 'Question/ChuNghiaXaHoi/Chuong2_p2.json' },
                { id: 'Chuong4', name: 'Chương 4', file: 'Question/ChuNghiaXaHoi/Chuong4.json' },
                { id: 'Chuong5', name: 'Chương 5', file: 'Question/ChuNghiaXaHoi/Chuong5.json' },
                { id: 'Chuong6_p1', name: 'Chương 6 (P1)', file: 'Question/ChuNghiaXaHoi/Chuong6_p1.json' },
                { id: 'Chuong6_p2_1', name: 'Chương 6 (P2-1)', file: 'Question/ChuNghiaXaHoi/Chuong6_p2_1.json' },
                { id: 'Chuong6_p2_2', name: 'Chương 6 (P2-2)', file: 'Question/ChuNghiaXaHoi/Chuong6_p2_2.json' },
                { id: 'Chuong7', name: 'Chương 7', file: 'Question/ChuNghiaXaHoi/Chuong7.json' },
                { id: 'OnTap', name: 'Ôn tập tổng hợp', file: 'Question/ChuNghiaXaHoi/OnTap.json' }
            ]
        },
        lsd: {
            containerId: 'chapter-list-lsd',
            chapters: [
                { id: 'lsd_chuong1', name: 'Chương 1', file: 'Question/LichSuDang/Quiz1/lich_su_dang_chuong1.json' },
                { id: 'lsd_chuong2', name: 'Chương 2', file: 'Question/LichSuDang/Quiz1/lich_su_dang_chuong2.json' },
                { id: 'lsd_chuong3', name: 'Chương 3', file: 'Question/LichSuDang/Quiz1/lich_su_dang_chuong3.json' },
                { id: 'lsd_chuong4', name: 'Chương 4', file: 'Question/LichSuDang/Quiz1/lich_su_dang_chuong4.json' },
                { id: 'lsd_chuong5', name: 'Chương 5', file: 'Question/LichSuDang/Quiz1/lich_su_dang_chuong5.json' },
                { id: 'lsd_chuong7', name: 'Chương 7', file: 'Question/LichSuDang/Quiz1/lich_su_dang_chuong7.json' },
                { id: 'lsd_quiz2', name: 'Quiz 2', file: 'Question/LichSuDang/Quiz2/quiz2.json' },
                { id: 'lsd_quiz_final_231', name: 'Quiz Final 231', file: 'Question/LichSuDang/Quiz_Final/quiz231.json' },
                { id: 'lsd_quiz_final_211', name: 'Quiz Final 211', file: 'Question/LichSuDang/Quiz_Final/211.json' },
                { id: 'lsd_quiz_final_60', name: 'Quiz Final 60 câu', file: 'Question/LichSuDang/Quiz_Final/de_lich_su_dang_60_cau.json' },
                { id: 'lsd_quiz_final_60_bo_2', name: 'Quiz Final bộ 2 - 60 câu', file: 'Question/LichSuDang/Quiz_Final/de_lich_su_dang_bo_2_60_cau.json' }
            ]
        },
        ai: {
            containerId: 'chapter-list-ai',
            chapters: [
                { id: 'ai_track3', name: 'Đề giữa kỳ Track 3 — AI Applications (80 câu)', file: 'Question/AI/quiz_80_cau_track_3_ai_applications.json' }
            ]
        }
    };

    // Fetch independently in parallel; render in the original category order.
    // On warm visits, cached files are read locally instead of making requests.
    const entries = Object.entries(categories).flatMap(([catKey, category]) =>
        category.chapters.map(chap => ({ catKey, chap, container: document.getElementById(category.containerId) })));
    const startMixBtn = document.getElementById('start-mix-btn');
    startBtn.disabled = true;
    if (startMixBtn) startMixBtn.disabled = true;
    // The notebook is based on local history and should open even while remote banks load.
    setupEventListeners();
    setupMobileUI();
    setupMistakeBook();
    renderHistory();
    const cache = await openQuestionCache();
    const loaded = await Promise.all(entries.map(async entry => {
        try {
            return { ...entry, data: await loadQuestionFile(entry.chap.file, cache) };
        } catch (e) {
            console.error(`Error loading ${entry.chap.file}:`, e);
            return { ...entry, error: e };
        }
    }));
    for (const { catKey, chap, container, data } of loaded) {
        if (!data) {
            if (container) {
                const failed = document.createElement('p');
                failed.className = 'meta';
                failed.textContent = chap.name + ' – Không tải được, vui lòng tải lại trang.';
                container.appendChild(failed);
            }
            continue;
        }
        const questions = data.quiz.questions.map(q => ({
            ...q, chapterId: chap.id, chapterName: chap.name
        }));
        state.allQuestions.push(...questions);
        state.chapters.push({ ...chap, category: catKey, count: questions.length });
        renderChapterCard(chap, questions.length, container);
        renderMixSelectionItem(chap, questions.length, catKey);
    }
    syncHomeSelection();
    if (startMixBtn) startMixBtn.disabled = false;

    setupMixControls();
    renderCustomQuizzes();
    setupFileUpload();

    // Fix "all" chapter selection
    const allChapCard = document.querySelector('.chapter-card[data-chapter="all"]');
    if (allChapCard) {
        allChapCard.onclick = () => {
            document.querySelectorAll('.chapter-card').forEach(c => c.classList.remove('selected'));
            allChapCard.classList.add('selected');
            syncHomeSelection();
        };
        // Show progress if exists
        const saved = localStorage.getItem('quiz_progress_all');
        if (saved) {
            const tag = document.createElement('div');
            tag.className = 'progress-tag';
            tag.textContent = 'Đang làm...';
            allChapCard.style.position = 'relative';
            allChapCard.appendChild(tag);
        }
    }
}

function renderMixSelectionItem(chap, count, category) {
    const listId = `mix-${category}-list`;
    const container = document.getElementById(listId);
    if (!container) return;

    const label = document.createElement('label');
    label.className = 'chapter-checkbox-item';
    label.innerHTML = `
        <input type="checkbox" class="mix-chapter-checkbox" data-id="${chap.id}">
        <span>${chap.name}</span>
        <span class="count-badge">${count} câu</span>
    `;
    container.appendChild(label);
}

function setupMixControls() {
    const selectAllBtn = document.getElementById('select-all-chapters');
    const startMixBtn = document.getElementById('start-mix-btn');

    if (selectAllBtn) {
        selectAllBtn.onclick = () => {
            const checkboxes = document.querySelectorAll('.mix-chapter-checkbox');
            const allChecked = Array.from(checkboxes).every(cb => cb.checked);
            checkboxes.forEach(cb => cb.checked = !allChecked);
            selectAllBtn.textContent = allChecked ? "Chọn tất cả" : "Bỏ chọn tất cả";
            updateMaxQuestionsCount();
        };
    }

    if (startMixBtn) {
        startMixBtn.onclick = startMixedQuiz;
    }

    // Add listener for individual checkboxes
    document.addEventListener('change', (e) => {
        if (e.target.classList.contains('mix-chapter-checkbox')) {
            updateMaxQuestionsCount();
        }
    });
}

function updateMaxQuestionsCount() {
    const selectedIds = Array.from(document.querySelectorAll('.mix-chapter-checkbox:checked'))
        .map(cb => cb.dataset.id);

    let total = 0;
    selectedIds.forEach(id => {
        const chap = state.chapters.find(c => c.id === id);
        if (chap) total += chap.count;
    });

    const maxInput = document.getElementById('max-questions');
    if (maxInput) {
        maxInput.value = total;
    }
}

function startMixedQuiz() {
    state.fromMistakes = false;
    const selectedIds = Array.from(document.querySelectorAll('.mix-chapter-checkbox:checked'))
        .map(cb => cb.dataset.id);

    if (selectedIds.length === 0) {
        alert('Vui lòng chọn ít nhất một chương để trộn đề!');
        return;
    }

    const maxQuestions = parseInt(document.getElementById('max-questions').value) || 50;

    // Filter questions from selected chapters
    let filteredQuestions = state.allQuestions.filter(q => selectedIds.includes(q.chapterId));

    if (filteredQuestions.length === 0) {
        alert('Không tìm thấy câu hỏi nào trong các chương đã chọn!');
        return;
    }

    // Shuffle all potential questions first
    filteredQuestions = shuffle([...filteredQuestions]);

    // Limit to max questions
    state.selectedQuestions = filteredQuestions.slice(0, maxQuestions);

    if (state.config.shuffleAnswers) {
        state.selectedQuestions = state.selectedQuestions.map(q => ({
            ...q,
            options: shuffle([...q.options])
        }));
    }

    state.activeQuizId = 'mixed_custom_' + Date.now();
    state.currentQuestionIndex = 0;
    state.navPage = 0;
    state.userAnswers = {};
    state.flaggedQuestions = new Set();
    state.checkedQuestions = new Set();
    state.reviewMode = false;
    state.timeRemaining = state.config.timeLimit * 60;
    state.elapsedTime = 0;

    homeScreen.classList.add('hidden');
    quizScreen.classList.remove('hidden');

    // Reset UI states
    document.getElementById('flag-btn').classList.remove('hidden');
    submitBtn.classList.remove('hidden');
    submitBtn.classList.add('btn-success');
    submitBtn.textContent = "Nộp bài ngay";
    submitBtn.onclick = endQuiz;

    renderSideNav();
    startTimer();
    renderQuestion();
}

function renderHistory() {
    const historyListEl = document.getElementById('history-list-mini');
    if (!historyListEl) return;

    const history = JSON.parse(localStorage.getItem('quiz_history') || '[]');

    if (history.length === 0) {
        historyListEl.innerHTML = '<p class="meta" style="text-align: center;">Chưa có lịch sử làm bài</p>';
        return;
    }

    historyListEl.innerHTML = '';
    history.reverse().forEach((item, index) => {
        const div = document.createElement('div');
        div.className = 'history-item';
        div.style.padding = '0.75rem 1rem';
        div.innerHTML = `
            <div class="history-info">
                <h4 style="font-size: 0.9rem;">${item.title}</h4>
                <div class="history-meta" style="font-size: 0.75rem;">${item.score}/${item.totalQuestions} • ${item.date}</div>
            </div>
            <button class="btn-outline" style="padding: 0.25rem 0.5rem; font-size: 0.75rem;" onclick="viewHistoryItem(${history.length - 1 - index})">Xem</button>
        `;
        historyListEl.appendChild(div);
    });
}

function viewHistoryItem(index) {
    state.fromMistakes = false;
    state.mistakeSnapshotReview = false;
    const history = JSON.parse(localStorage.getItem('quiz_history') || '[]');
    const item = history[index];
    if (!item) return;

    state.selectedQuestions = item.questions;
    state.userAnswers = item.userAnswers;
    state.flaggedQuestions = new Set();
    state.checkedQuestions = new Set();
    state.reviewMode = true;
    state.currentQuestionIndex = 0;
    state.navPage = 0;

    homeScreen.classList.add('hidden');
    quizScreen.classList.remove('hidden');
    renderSideNav();
    renderQuestion();
}

function renderChapterCard(chap, count, container) {
    const card = document.createElement('div');
    card.className = 'chapter-card premium-card';
    card.dataset.chapter = chap.id;
    card.innerHTML = `
        <h3>${chap.name}</h3>
        <p class="meta">${count} câu hỏi</p>
    `;

    // Show progress tag if exists
    const saved = localStorage.getItem(`quiz_progress_${chap.id}`);
    if (saved) {
        const tag = document.createElement('div');
        tag.className = 'progress-tag';
        tag.textContent = 'Đang làm...';
        card.style.position = 'relative';
        card.appendChild(tag);
    }

    card.onclick = () => {
        document.querySelectorAll('.chapter-card').forEach(c => c.classList.remove('selected'));
        card.classList.add('selected');
        syncHomeSelection();
    };
    container.appendChild(card);
}

// Update only the state-dependent UI, retaining all loaded bank data and cards.
function refreshProgressTags() {
    document.querySelectorAll('.chapter-card[data-chapter]').forEach(card => {
        const saved = localStorage.getItem(`quiz_progress_${card.dataset.chapter}`);
        const tag = card.querySelector('.progress-tag');
        if (saved && !tag) {
            const next = document.createElement('div');
            next.className = 'progress-tag';
            next.textContent = 'Đang làm...';
            card.style.position = 'relative';
            card.appendChild(next);
        } else if (!saved && tag) {
            tag.remove();
        }
    });
}

function syncHomeSelection() {
    const selected = document.querySelector('.chapter-card.selected');
    const label = document.getElementById('selected-quiz-label');
    startBtn.disabled = !selected;
    if (label) {
        label.textContent = selected ? selected.querySelector('h3').textContent : 'Chọn một bộ đề để bắt đầu';
    }
}

let renderedQuestion = null;
let renderedReviewMode = null;
const mobileQuery = () => window.matchMedia('(max-width: 820px)');

function closeQuestionList() {
    const dialog = document.getElementById('question-list-dialog');
    if (dialog?.open) dialog.close();
}

function setupMobileUI() {
    const dialog = document.getElementById('question-list-dialog');
    const panel = document.getElementById('question-nav-panel');
    const sidebar = document.querySelector('.quiz-sidebar');
    const media = mobileQuery();
    const settings = document.getElementById('quiz-settings');
    settings.open = !media.matches;
    const onResize = () => {
        closeQuestionList();
        if (!media.matches) settings.open = true;
    };
    if (media.addEventListener) media.addEventListener('change', onResize);
    else media.addListener(onResize);
    document.getElementById('open-question-list').onclick = () => {
        state.navPage = Math.floor(state.currentQuestionIndex / state.pageSize);
        renderSideNav();
        document.getElementById('mobile-question-summary').textContent =
            `Đã trả lời ${Object.keys(state.userAnswers).length}/${state.selectedQuestions.length} câu`;
        document.getElementById('mobile-nav-host').appendChild(panel);
        dialog.showModal();
    };
    document.getElementById('close-question-list').onclick = closeQuestionList;
    dialog.addEventListener('close', () => sidebar.appendChild(panel));
    dialog.addEventListener('click', e => { if (e.target === dialog) closeQuestionList(); });
    syncHomeSelection();
}

function showHome() {
    state.fromMistakes = false;
    state.mistakeSnapshotReview = false;
    document.getElementById('mistake-screen').classList.add('hidden');
    closeQuestionList();
    renderedQuestion = null;
    renderedReviewMode = null;
    clearInterval(state.timer);
    state.timer = null;
    state.reviewMode = false;
    state.activeQuizId = null;
    quizScreen.classList.add('hidden');
    resultScreen.classList.add('hidden');
    homeScreen.classList.remove('hidden');
    refreshProgressTags();
    syncHomeSelection();
    renderHistory();
    updateMistakeSummary();
    window.scrollTo(0, 0);
}

function setupEventListeners() {
    startBtn.onclick = startQuiz;
    nextBtn.onclick = () => navigate(1);
    prevBtn.onclick = () => navigate(-1);
    submitBtn.onclick = endQuiz;
    document.getElementById('flag-btn').onclick = toggleFlag;
    document.getElementById('review-btn').onclick = startReview;
    document.getElementById('result-home-btn').onclick = showHome;

    document.getElementById('back-home-btn').onclick = () => {
        if (state.reviewMode) {
            returnFromQuiz();
            return;
        }
        if (confirm(state.fromMistakes ? 'Lưu lại tiến trình và quay về sổ câu sai?' : 'Lưu lại tiến trình và quay về trang chủ?')) {
            saveProgress();
            returnFromQuiz();
        }
    };

    document.getElementById('check-btn').onclick = checkAnswer;

    document.getElementById('shuffle-questions').onchange = (e) => state.config.shuffleQuestions = e.target.checked;
    document.getElementById('shuffle-answers').onchange = (e) => state.config.shuffleAnswers = e.target.checked;
    document.getElementById('instant-feedback').onchange = (e) => state.config.instantFeedback = e.target.checked;
    document.getElementById('time-limit').onchange = (e) => state.config.timeLimit = parseInt(e.target.value);

    document.getElementById('clear-data-btn').onclick = clearAllData;

    // Keyboard navigation: Enter, ArrowRight to go next, ArrowLeft to go back
    document.addEventListener('keydown', (e) => {
        if (quizScreen.classList.contains('hidden') || document.getElementById('question-list-dialog')?.open) return;
        if (e.target.closest?.('button, input, select, textarea')) return;

        if (e.key === 'Enter' || e.key === 'ArrowRight') {
            if (state.currentQuestionIndex < state.selectedQuestions.length - 1) {
                navigate(1);
            }
        } else if (e.key === 'ArrowLeft') {
            if (state.currentQuestionIndex > 0) {
                navigate(-1);
            }
        }
    });
}

function toggleFlag() {
    const idx = state.currentQuestionIndex;
    if (state.flaggedQuestions.has(idx)) {
        state.flaggedQuestions.delete(idx);
    } else {
        state.flaggedQuestions.add(idx);
    }
    renderQuestion();
}

function startQuiz() {
    state.fromMistakes = false;
    const selectedChap = document.querySelector('.chapter-card.selected');
    if (!selectedChap) {
        alert('Vui lòng chọn một chương để bắt đầu!');
        return;
    }

    const chapId = selectedChap.dataset.chapter;
    state.activeQuizId = chapId;

    // Check for saved progress
    const saved = localStorage.getItem(`quiz_progress_${chapId}`);
    if (saved && !state.reviewMode) {
        const data = JSON.parse(saved);
        if (confirm(`Bạn có muốn tiếp tục tiến trình đang dở của ${selectedChap.querySelector('h3').textContent} không?`)) {
            state.selectedQuestions = data.questions;
            state.userAnswers = data.userAnswers;
            state.flaggedQuestions = new Set(data.flaggedQuestions);
            state.checkedQuestions = new Set(data.checkedQuestions || []);
            state.currentQuestionIndex = data.currentIndex;
            state.timeRemaining = data.timeRemaining;
            state.elapsedTime = data.elapsedTime;
            state.navPage = Math.floor(state.currentQuestionIndex / state.pageSize);
            state.reviewMode = false;
            if (Number.isInteger(data.timeLimit)) {
                state.config.timeLimit = data.timeLimit;
                document.getElementById('time-limit').value = String(data.timeLimit);
            } else if (state.timeRemaining > 0 && state.config.timeLimit === 0) {
                state.config.timeLimit = Math.ceil(state.timeRemaining / 60);
            } else if (state.timeRemaining <= 0) {
                state.config.timeLimit = 0;
            }
            document.getElementById('flag-btn').classList.remove('hidden');
            submitBtn.classList.add('btn-success');
            submitBtn.textContent = 'Nộp bài ngay';
            submitBtn.onclick = endQuiz;

            homeScreen.classList.add('hidden');
            quizScreen.classList.remove('hidden');
            renderSideNav();
            startTimer();
            renderQuestion();
            return;
        } else {
            localStorage.removeItem(`quiz_progress_${chapId}`);
        }
    }

    state.selectedQuestions = chapId === 'all'
        ? [...state.allQuestions]
        : state.allQuestions.filter(q => q.chapterId === chapId);

    if (state.selectedQuestions.length === 0) {
        alert('Không tìm thấy câu hỏi. Vui lòng chọn bộ đề khác.');
        return;
    }
    if (state.config.shuffleQuestions) {
        state.selectedQuestions = shuffle(state.selectedQuestions);
    }

    if (state.config.shuffleAnswers) {
        state.selectedQuestions = state.selectedQuestions.map(q => ({
            ...q,
            options: shuffle([...q.options])
        }));
    }

    state.currentQuestionIndex = 0;
    state.navPage = 0;
    state.userAnswers = {};
    state.flaggedQuestions = new Set();
    state.checkedQuestions = new Set();
    state.reviewMode = false;
    state.timeRemaining = state.config.timeLimit * 60;
    state.elapsedTime = 0;

    homeScreen.classList.add('hidden');
    quizScreen.classList.remove('hidden');

    // Reset UI states
    document.getElementById('flag-btn').classList.remove('hidden');
    submitBtn.classList.remove('hidden');
    submitBtn.classList.add('btn-success');
    submitBtn.textContent = "Nộp bài ngay";
    submitBtn.onclick = endQuiz;

    renderSideNav();
    startTimer();
    renderQuestion();
}

function renderSideNav() {
    const grid = document.getElementById('side-nav-grid');
    const pagination = document.getElementById('nav-pagination');
    grid.innerHTML = '';
    pagination.innerHTML = '';

    const start = state.navPage * state.pageSize;
    const end = Math.min(start + state.pageSize, state.selectedQuestions.length);
    const totalPages = Math.ceil(state.selectedQuestions.length / state.pageSize);

    for (let i = start; i < end; i++) {
        const box = document.createElement('button');
        box.type = 'button';
        box.className = 'nav-box';
        box.setAttribute('aria-label', `Câu ${i+1}`);
        if (state.currentQuestionIndex === i) box.classList.add('current');
        if (state.userAnswers[i] !== undefined) box.classList.add('answered');
        if (state.flaggedQuestions.has(i)) box.classList.add('flagged');

        if (state.reviewMode) {
            const isCorrect = isCorrectAnswer(state.selectedQuestions[i], state.userAnswers[i]);
            box.classList.add(isCorrect ? 'correct' : 'incorrect');
        }

        box.innerHTML = `
            ${i + 1}
            <div class="nav-flag-indicator">
                <svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>
            </div>
        `;
        box.id = `nav-box-${i}`;
        box.onclick = () => {
            state.currentQuestionIndex = i;
            closeQuestionList();
            renderQuestion();
            if (!state.reviewMode) saveProgress();
        };
        grid.appendChild(box);
    }

    if (totalPages > 1) {
        const prevPage = document.createElement('button');
        prevPage.className = 'btn-outline btn-nav-page';
        prevPage.textContent = '← Trước';
        prevPage.disabled = state.navPage === 0;
        prevPage.onclick = () => {
            state.navPage--;
            renderSideNav();
        };

        const nextPage = document.createElement('button');
        nextPage.className = 'btn-outline btn-nav-page';
        nextPage.textContent = 'Sau →';
        nextPage.disabled = state.navPage === totalPages - 1;
        nextPage.onclick = () => {
            state.navPage++;
            renderSideNav();
        };

        pagination.appendChild(prevPage);
        pagination.appendChild(nextPage);
    }
}

function renderQuestion() {
    const q = state.selectedQuestions[state.currentQuestionIndex];
    if (!q) return;
    const card = document.querySelector('.question-card');
    const changed = renderedQuestion !== q || renderedReviewMode !== state.reviewMode;
    const oldScroll = card.scrollTop;
    renderedQuestion = q;
    renderedReviewMode = state.reviewMode;
    quizScreen.classList.toggle('review-mode', state.reviewMode);
    quizScreen.classList.toggle('from-mistakes', state.fromMistakes);
    const back = document.getElementById('back-home-btn');
    const backLabel = state.fromMistakes ? 'Sổ câu sai' : 'Trang chủ';
    back.querySelector('.back-home-label').textContent = backLabel;
    back.title = backLabel;
    back.setAttribute('aria-label', 'Quay về ' + backLabel);
    const questionTextEl = document.getElementById('question-text');
    const optionsListEl = document.getElementById('options-list');
    const questionCounter = document.getElementById('question-counter');
    const progressFill = document.getElementById('progress-fill');
    const chapTitle = document.getElementById('current-chap-title');

    chapTitle.textContent = state.mistakeSnapshotReview && state.reviewMode ? 'Lần trả lời sai gần nhất' : q.chapterName;
    questionCounter.textContent = `Câu ${state.currentQuestionIndex + 1}/${state.selectedQuestions.length}`;
    progressFill.style.width = `${((state.currentQuestionIndex + 1) / state.selectedQuestions.length) * 100}%`;

    // Simple markdown table support
    let formattedText = q.question_text.replace(/\n/g, '<br>');
    if (formattedText.includes('|')) {
        formattedText = parseMarkdownTable(q.question_text);
    }
    questionTextEl.innerHTML = formattedText;
    // Keep wide tables scrollable horizontally without shrinking the entire reading area.
    questionTextEl.querySelectorAll('table').forEach(table => {
        const wrap = document.createElement('div');
        wrap.className = 'question-table-scroll';
        table.parentNode.insertBefore(wrap, table);
        wrap.appendChild(table);
    });

    optionsListEl.innerHTML = '';
    // Check Answer Logic
    const hasChecked = state.checkedQuestions.has(state.currentQuestionIndex);
    const checkBtn = document.getElementById('check-btn');

    if (state.config.instantFeedback && !state.reviewMode) {
        checkBtn.classList.remove('hidden');
        checkBtn.disabled = state.userAnswers[state.currentQuestionIndex] === undefined || hasChecked;
    } else {
        checkBtn.classList.add('hidden');
    }

    q.options.forEach((opt, index) => {
        const item = document.createElement('div');
        item.className = 'option-item';
        item.setAttribute('role', 'button');
        item.tabIndex = state.reviewMode || hasChecked ? -1 : 0;
        item.setAttribute('aria-disabled', String(state.reviewMode || hasChecked));

        const isSelected = state.userAnswers[state.currentQuestionIndex] === opt.text;
        if (isSelected) item.classList.add('selected');
        item.setAttribute('aria-pressed', String(isSelected));

        if (state.reviewMode || hasChecked) {
            if (opt.is_correct) {
                item.classList.add('correct');
                if (!isSelected) item.classList.add('should-have-selected');
            } else if (isSelected) {
                item.classList.add('incorrect');
            }
        }

        item.innerHTML = `
            <div class="option-id">${String.fromCharCode(65 + index)}</div>
            <div class="option-text">${opt.text}</div>
            ${(state.reviewMode || hasChecked) && opt.is_correct ? '<div class="review-indicator correct-text">✓ Đáp án đúng</div>' : ''}
            ${(state.reviewMode || hasChecked) && isSelected && !opt.is_correct ? '<div class="review-indicator incorrect-text">✕ Bạn đã chọn</div>' : ''}
        `;

        item.onclick = () => {
            if (state.reviewMode || hasChecked) return; // Disable selection if checked or in review mode
            state.userAnswers[state.currentQuestionIndex] = opt.text;
            saveProgress(); // Auto save on every click
            renderQuestion();
        };
        item.onkeydown = e => {
            if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); item.click(); }
        };
        optionsListEl.appendChild(item);
    });

    // Explanations must remain hidden until an answer is checked or reviewed.
    const explanationEl = document.getElementById('answer-explanation');
    const explanation = typeof q.explanation === 'string' ? q.explanation : '';
    const showExplanation = Boolean(explanation && (state.reviewMode || hasChecked));
    explanationEl.classList.toggle('hidden', !showExplanation);
    explanationEl.textContent = showExplanation ? (q.answer_status === 'tham_khao' ? 'Đáp án tham khảo (chưa có đáp án chính thức). ' : '') + 'Giải thích: ' + explanation : '';

    // Update navigation buttons
    prevBtn.disabled = state.currentQuestionIndex === 0;
    prevBtn.style.visibility = state.currentQuestionIndex === 0 ? 'hidden' : 'visible';

    // Auto-switch side nav page if question is out of current page
    const expectedPage = Math.floor(state.currentQuestionIndex / state.pageSize);
    if (expectedPage !== state.navPage) {
        state.navPage = expectedPage;
        renderSideNav();
    } else {
        // Just update classes if on same page
        document.querySelectorAll('.nav-box').forEach(box => {
            box.classList.remove('current');
        });
        const currentNavBox = document.getElementById(`nav-box-${state.currentQuestionIndex}`);
        if (currentNavBox) currentNavBox.classList.add('current');

        Object.keys(state.userAnswers).forEach(idx => {
            const box = document.getElementById(`nav-box-${idx}`);
            if (box) box.classList.add('answered');
        });

        // Update Flag indicators in sidebar
        const start = state.navPage * state.pageSize;
        const end = Math.min(start + state.pageSize, state.selectedQuestions.length);
        for (let i = start; i < end; i++) {
            const box = document.getElementById(`nav-box-${i}`);
            if (box) {
                if (state.flaggedQuestions.has(i)) {
                    box.classList.add('flagged');
                } else {
                    box.classList.remove('flagged');
                }
            }
        }

        // Update Flag button state
        const flagBtn = document.getElementById('flag-btn');
        if (state.flaggedQuestions.has(state.currentQuestionIndex)) {
            flagBtn.classList.add('active');
            flagBtn.innerHTML = `<svg class="flag-icon" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg> Đã đánh dấu`;
        } else {
            flagBtn.classList.remove('active');
            flagBtn.innerHTML = `<svg class="flag-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg> Đánh dấu`;
        }
    }

    // In our new UI, we have a dedicated submit button and a next button
    if (state.currentQuestionIndex === state.selectedQuestions.length - 1) {
        nextBtn.style.visibility = 'hidden';
        if (!state.reviewMode) {
            submitBtn.classList.remove('hidden');
        }
    } else {
        nextBtn.style.visibility = 'visible';
        nextBtn.textContent = 'Câu tiếp theo';
        if (!state.reviewMode) {
            submitBtn.classList.add('hidden');
        }
    }

    if (state.reviewMode) {
        submitBtn.classList.remove('hidden');
        submitBtn.classList.remove('btn-success');
        submitBtn.textContent = state.fromMistakes ? "Về sổ câu sai" : "Quay về trang chủ";
        submitBtn.onclick = returnFromQuiz;
        document.getElementById('flag-btn').classList.add('hidden');
    }

    const isLast = state.currentQuestionIndex === state.selectedQuestions.length - 1;
    quizScreen.classList.toggle('last-question', isLast);
    nextBtn.disabled = isLast;
    nextBtn.onclick = () => navigate(1);

    if (changed) {
        card.scrollTop = 0;
        if (!mobileQuery().matches) window.scrollTo(0, 0);
    } else {
        card.scrollTop = oldScroll;
    }
}

function navigate(direction) {
    const next = state.currentQuestionIndex + direction;
    if (next < 0 || next >= state.selectedQuestions.length) return;
    state.currentQuestionIndex = next;
    renderQuestion();
    if (!state.reviewMode) saveProgress();
}

function shuffle(array) {
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
}

function startTimer() {
    if (state.timer) clearInterval(state.timer);

    const timerVal = document.getElementById('timer-val');
    const sideTimerVal = document.getElementById('side-timer-val');
    const timerDisplay = document.getElementById('quiz-timer');
    const timerLabel = document.querySelector('.timer-label');
    timerDisplay.classList.remove('low');
    const startSeconds = state.config.timeLimit === 0 ? state.elapsedTime : state.timeRemaining;
    const initialTime = `${String(Math.floor(startSeconds / 60)).padStart(2, '0')}:${String(startSeconds % 60).padStart(2, '0')}`;
    timerVal.textContent = initialTime;
    if (sideTimerVal) sideTimerVal.textContent = initialTime;

    if (state.config.timeLimit === 0) {
        if (timerLabel) timerLabel.textContent = "Thời gian đã trôi qua";
    } else {
        if (timerLabel) timerLabel.textContent = "Thời gian còn lại";
    }

    state.timer = setInterval(() => {
        let timeStr = "";

        if (state.config.timeLimit === 0) {
            state.elapsedTime++;
            const mins = Math.floor(state.elapsedTime / 60);
            const secs = state.elapsedTime % 60;
            timeStr = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
        } else {
            state.timeRemaining--;
            const mins = Math.floor(state.timeRemaining / 60);
            const secs = state.timeRemaining % 60;
            timeStr = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;

            if (state.timeRemaining <= 60) {
                timerDisplay.classList.add('low');
            }

            if (state.timeRemaining <= 0) {
                clearInterval(state.timer);
                endQuiz();
            }
        }

        timerVal.textContent = timeStr;
        if (sideTimerVal) sideTimerVal.textContent = timeStr;
    }, 1000);
}

function endQuiz() {
    if (state.reviewMode) {
        returnFromQuiz();
        return;
    }

    if (state.timeRemaining > 0 && state.config.timeLimit !== 0 && !confirm('Bạn có chắc chắn muốn nộp bài?')) return;

    closeQuestionList();
    // Remove saved progress for this chapter as it's finished
    localStorage.removeItem(`quiz_progress_${state.activeQuizId}`);

    clearInterval(state.timer);
    quizScreen.classList.add('hidden');
    resultScreen.classList.remove('hidden');

    calculateResults();
    saveToHistory();
    window.scrollTo(0, 0);
}

function saveProgress() {
    if (state.reviewMode) return;
    const data = {
        questions: state.selectedQuestions,
        userAnswers: state.userAnswers,
        flaggedQuestions: Array.from(state.flaggedQuestions),
        checkedQuestions: Array.from(state.checkedQuestions),
        currentIndex: state.currentQuestionIndex,
        timeRemaining: state.timeRemaining,
        timeLimit: state.config.timeLimit,
        elapsedTime: state.elapsedTime,
        timestamp: new Date().getTime()
    };
    localStorage.setItem(`quiz_progress_${state.activeQuizId}`, JSON.stringify(data));
}

function isCorrectAnswer(question, answer) {
    return question.options.some(option => option.is_correct && option.text === answer);
}

function saveToHistory() {
    let totalCorrect = 0;
    state.selectedQuestions.forEach((q, idx) => {
        if (isCorrectAnswer(q, state.userAnswers[idx])) totalCorrect++;
    });

    const history = readAttemptHistory();
    let title = 'Bộ đề tùy chỉnh';

    if (state.activeQuizId === MISTAKE_PRACTICE_ID) {
        title = 'Ôn câu sai';
    } else if (state.activeQuizId === 'all') {
        title = 'Tổng hợp tất cả';
    } else if (state.activeQuizId && state.activeQuizId.startsWith('mixed_custom_')) {
        const selectedCount = document.querySelectorAll('.mix-chapter-checkbox:checked').length;
        title = `Tổng hợp (${selectedCount} chương)`;
    } else if (state.selectedQuestions[0]?.chapterName) {
        title = state.selectedQuestions[0].chapterName;
    }

    const attempt = {
        title: title,
        date: new Date().toLocaleString('vi-VN', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        }),
        score: totalCorrect,
        totalQuestions: state.selectedQuestions.length,
        questions: state.selectedQuestions,
        userAnswers: state.userAnswers
    };

    recordMistakeAttempt(attempt);
    history.push(attempt);
    // The mistake notebook is independent of this recent-history limit.
    if (history.length > 20) history.shift();
    try {
        localStorage.setItem('quiz_history', JSON.stringify(history));
    } catch (e) {
        console.warn('Could not save history', e);
        alert('Bộ nhớ trình duyệt không đủ để lưu lượt làm bài vào lịch sử.');
    }
}

function clearAllData() {
    if (confirm('⚠️ CẢNH BÁO: Bạn sẽ xóa TOÀN BỘ lịch sử làm bài, sổ câu sai và tiến trình đang dở. Hành động này KHÔNG THỂ hoàn tác!\n\nBạn có chắc chắn muốn tiếp tục?')) {
        // Clear all quiz-related data from localStorage
        const keysToRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key.startsWith('quiz_')) {
                keysToRemove.push(key);
            }
        }
        keysToRemove.forEach(key => localStorage.removeItem(key));
        mistakeBook = null;
        mistakeStorageWarning = false;

        state.allQuestions = state.allQuestions.filter(q => !q.chapterId?.startsWith('custom_'));
        renderCustomQuizzes();
        showHome();
        alert('Đã xóa toàn bộ dữ liệu!');
    }
}

function calculateResults() {
    let totalCorrect = 0;
    const chapStats = {};

    state.selectedQuestions.forEach((q, idx) => {
        const userAns = state.userAnswers[idx];
        const isCorrect = isCorrectAnswer(q, userAns);

        if (isCorrect) totalCorrect++;

        const hasTopic = q.chapterId?.startsWith('tthcm_') && q.topic;
        const statsKey = hasTopic ? 'tthcm:' + q.topic : q.chapterId;
        if (!chapStats[statsKey]) {
            chapStats[statsKey] = { name: hasTopic ? q.topic : q.chapterName, correct: 0, total: 0 };
        }
        chapStats[statsKey].total++;
        if (isCorrect) chapStats[statsKey].correct++;
    });

    document.getElementById('total-score').textContent = `${totalCorrect}/${state.selectedQuestions.length}`;

    const statsGrid = document.getElementById('chapter-stats');
    statsGrid.innerHTML = '';

    Object.values(chapStats).forEach(stat => {
        const item = document.createElement('div');
        item.className = 'premium-card';
        const percent = Math.round((stat.correct / stat.total) * 100);
        item.innerHTML = `
            <h4>${stat.name}</h4>
            <p style="font-size: 1.5rem; font-weight: 700; margin: 10px 0;">${percent}%</p>
            <p class="meta">${stat.correct}/${stat.total} câu đúng</p>
        `;
        statsGrid.appendChild(item);
    });
}

function parseMarkdownTable(text) {
    const lines = text.split('\n');
    let html = '';
    let inTable = false;

    lines.forEach(line => {
        if (line.trim().startsWith('|')) {
            if (!inTable) {
                html += '<table>';
                inTable = true;
            }
            const cells = line.split('|').filter(c => c.trim().length > 0 || c === '');
            if (line.includes('---')) return; // Skip separator row

            html += '<tr>';
            cells.forEach(cell => {
                html += `<td>${cell.trim()}</td>`;
            });
            html += '</tr>';
        } else {
            if (inTable) {
                html += '</table>';
                inTable = false;
            }
            html += line + '<br>';
        }
    });

    if (inTable) html += '</table>';
    return html;
}

function checkAnswer() {
    if (state.userAnswers[state.currentQuestionIndex] === undefined) return;
    state.checkedQuestions.add(state.currentQuestionIndex);
    saveProgress();
    renderQuestion();
    const explanation = document.getElementById('answer-explanation');
    if (mobileQuery().matches && !explanation.classList.contains('hidden')) {
        explanation.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
}

function startReview() {
    state.mistakeSnapshotReview = false;
    state.reviewMode = true;
    state.currentQuestionIndex = 0;
    state.navPage = 0;

    resultScreen.classList.add('hidden');
    quizScreen.classList.remove('hidden');

    renderSideNav();
    renderQuestion();
}

// ===================== CUSTOM QUIZ UPLOAD =====================

function setupFileUpload() {
    const uploadArea = document.getElementById('upload-area');
    const fileInput = document.getElementById('quiz-file-input');

    if (!uploadArea || !fileInput) return;

    uploadArea.onclick = () => fileInput.click();

    uploadArea.ondragover = (e) => {
        e.preventDefault();
        uploadArea.classList.add('dragover');
    };

    uploadArea.ondragleave = () => {
        uploadArea.classList.remove('dragover');
    };

    uploadArea.ondrop = (e) => {
        e.preventDefault();
        uploadArea.classList.remove('dragover');
        const file = e.dataTransfer.files[0];
        if (file) processUploadedFile(file);
    };

    fileInput.onchange = (e) => {
        const file = e.target.files[0];
        if (file) processUploadedFile(file);
    };
}

function processUploadedFile(file) {
    if (!file.name.endsWith('.json')) {
        alert('Vui lòng chọn file JSON!');
        return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const data = JSON.parse(e.target.result);

            // Validate structure
            if (!data.quiz || !data.quiz.questions || !Array.isArray(data.quiz.questions)) {
                alert('File JSON không đúng định dạng! Vui lòng tải file mẫu để xem cấu trúc.');
                return;
            }

            // Check if questions have required fields
            for (const q of data.quiz.questions) {
                if (!q.question_text || !q.options || !Array.isArray(q.options)) {
                    alert('Một số câu hỏi thiếu thông tin bắt buộc (question_text, options).');
                    return;
                }
                const hasCorrect = q.options.some(o => o.is_correct === true);
                if (!hasCorrect) {
                    alert(`Câu hỏi "${q.question_text.substring(0, 30)}..." không có đáp án đúng (is_correct: true).`);
                    return;
                }
            }

            // Save to localStorage
            const customQuizzes = JSON.parse(localStorage.getItem('quiz_custom') || '[]');
            const quizId = 'custom_' + Date.now();
            const quizName = data.quiz.title || file.name.replace('.json', '');

            customQuizzes.push({
                id: quizId,
                name: quizName,
                questions: data.quiz.questions,
                uploadedAt: new Date().toLocaleString('vi-VN')
            });

            localStorage.setItem('quiz_custom', JSON.stringify(customQuizzes));

            alert(`Đã thêm bộ đề "${quizName}" với ${data.quiz.questions.length} câu hỏi!`);
            renderCustomQuizzes();

        } catch (err) {
            console.error(err);
            alert('Lỗi khi đọc file JSON. Vui lòng kiểm tra lại định dạng file.');
        }
    };
    reader.readAsText(file);
}

function renderCustomQuizzes() {
    const container = document.getElementById('custom-quiz-list');
    if (!container) return;

    const customQuizzes = JSON.parse(localStorage.getItem('quiz_custom') || '[]');

    container.innerHTML = '';

    if (customQuizzes.length === 0) {
        container.innerHTML = '<p class="meta" style="grid-column: 1/-1; text-align: center;">Chưa có bộ đề tự tạo nào</p>';
        return;
    }

    customQuizzes.forEach((quiz, index) => {
        const card = document.createElement('div');
        card.className = 'chapter-card premium-card';
        card.dataset.chapter = quiz.id;
        card.style.position = 'relative';

        card.innerHTML = `
            <h3>${quiz.name}</h3>
            <p class="meta">${quiz.questions.length} câu hỏi</p>
            <div class="custom-card-actions">
                <button class="btn-outline btn-delete-quiz" onclick="event.stopPropagation(); deleteCustomQuiz(${index})">Xóa</button>
            </div>
        `;

        card.onclick = () => {
            document.querySelectorAll('.chapter-card').forEach(c => c.classList.remove('selected'));
            card.classList.add('selected');
        syncHomeSelection();
        };

        // Check for saved progress
        const saved = localStorage.getItem(`quiz_progress_${quiz.id}`);
        if (saved) {
            const tag = document.createElement('div');
            tag.className = 'progress-tag';
            tag.textContent = 'Đang làm...';
            card.appendChild(tag);
        }

        container.appendChild(card);

        // Add to allQuestions for "Tổng hợp" mode
        quiz.questions.forEach(q => {
            const exists = state.allQuestions.find(aq =>
                aq.question_text === q.question_text && aq.chapterId === quiz.id
            );
            if (!exists) {
                state.allQuestions.push({
                    ...q,
                    chapterId: quiz.id,
                    chapterName: quiz.name
                });
            }
        });
    });
}

function deleteCustomQuiz(index) {
    if (!confirm('Bạn có chắc muốn xóa bộ đề này?')) return;

    const customQuizzes = JSON.parse(localStorage.getItem('quiz_custom') || '[]');
    const quizId = customQuizzes[index].id;

    // Remove associated progress
    localStorage.removeItem(`quiz_progress_${quizId}`);

    // Remove quiz
    customQuizzes.splice(index, 1);
    localStorage.setItem('quiz_custom', JSON.stringify(customQuizzes));
    state.allQuestions = state.allQuestions.filter(q => q.chapterId !== quizId);
    renderCustomQuizzes();
    refreshProgressTags();
    syncHomeSelection();
}

// A separate notebook survives the 20-attempt history limit.
// Identifies the same question even when answer order is shuffled.
const MISTAKE_KEY = 'quiz_mistake_book_v1';
const MISTAKE_PRACTICE_ID = 'mistake_practice';
const MISTAKE_BATCH_SIZE = 40;
let mistakeBook = null;
let mistakeStorageWarning = false;
let mistakeVisibleLimit = 20;
let visibleMistakes = [];

function normalizedQuestionText(value) {
    return String(value ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
}

function mistakeFingerprint(q) {
    // Include correct-answer flags to avoid merging conflicting answer keys.
    const options = (q.options || []).map(o =>
        JSON.stringify([normalizedQuestionText(o.text), Boolean(o.is_correct)])
    ).sort();
    return JSON.stringify([normalizedQuestionText(q.question_text), options]);
}

function readAttemptHistory() {
    try {
        const history = JSON.parse(localStorage.getItem('quiz_history') || '[]');
        return Array.isArray(history) ? history : [];
    } catch (e) { return []; }
}

function applyAttemptToMistakes(book, attempt) {
    if (!Array.isArray(attempt?.questions)) return;
    const entries = new Map(book.items.map(item => [mistakeFingerprint(item.question), item]));
    attempt.questions.forEach((q, i) => {
        if (typeof q?.question_text !== 'string' || !Array.isArray(q.options) || !q.options.some(o => o.is_correct)) return;
        const answer = attempt.userAnswers?.[i];
        if (answer === undefined || answer === null) return; // Not attempted, not an answered mistake.
        const key = mistakeFingerprint(q);
        const existing = entries.get(key);
        if (isCorrectAnswer(q, answer)) {
            if (existing && !existing.corrected) {
                existing.corrected = true;
                existing.correctedDate = attempt.date;
            }
            return;
        }
        book.sequence++;
        const item = existing || { wrongCount: 0 };
        item.question = q;
        item.wrongCount++;
        item.lastWrongAnswer = answer;
        item.lastWrongDate = attempt.date || '';
        item.lastWrongOrder = book.sequence;
        item.corrected = false;
        item.correctedDate = '';
        entries.set(key, item);
    });
    book.items = Array.from(entries.values());
}

function persistMistakeBook() {
    try {
        localStorage.setItem(MISTAKE_KEY, JSON.stringify(mistakeBook));
        mistakeStorageWarning = false;
    } catch (e) {
        // Keep unsaved data in memory and report the failure instead of silently dropping it.
        mistakeStorageWarning = true;
        console.warn('Could not persist mistake notebook', e);
    }
}

function getMistakeBook() {
    if (mistakeBook) return mistakeBook;
    try {
        const saved = JSON.parse(localStorage.getItem(MISTAKE_KEY) || 'null');
        if (saved?.version === 1 && Array.isArray(saved.items)) {
            mistakeBook = saved;
            return mistakeBook;
        }
    } catch (e) { console.warn('Could not read mistake notebook', e); }
    mistakeBook = { version: 1, sequence: 0, items: [] };
    // Migrate the still-available older submissions exactly once, in chronological order.
    readAttemptHistory().forEach(attempt => applyAttemptToMistakes(mistakeBook, attempt));
    persistMistakeBook();
    return mistakeBook;
}

function recordMistakeAttempt(attempt) {
    applyAttemptToMistakes(getMistakeBook(), attempt);
    persistMistakeBook();
    updateMistakeSummary();
}

function mistakeSubject(q) {
    const chapter = state.chapters.find(c => c.id === q.chapterId);
    const id = String(q.chapterId || '');
    if (chapter?.category === 'tthcm' || id.startsWith('tthcm_')) return 'tthcm';
    if (chapter?.category === 'mmt' || id.startsWith('chap')) return 'mmt';
    if (chapter?.category === 'cnxh' || id.startsWith('Chuong') || id === 'OnTap') return 'cnxh';
    if (chapter?.category === 'lsd' || id.startsWith('lsd_')) return 'lsd';
    if (chapter?.category === 'ai' || id.startsWith('ai_')) return 'ai';
    return 'other';
}

function updateMistakeSummary() {
    const items = getMistakeBook().items;
    const pending = items.filter(item => !item.corrected).length;
    document.getElementById('home-mistake-count').textContent = String(pending);
    document.getElementById('home-mistake-summary').textContent =
        items.length ? `${items.length} câu từng sai · ${items.length - pending} đã sửa` : 'Các câu sai sẽ tự động được lưu sau khi nộp bài.';
    document.getElementById('mistake-storage-warning').classList.toggle('hidden', !mistakeStorageWarning);
    document.getElementById('home-mistake-warning').classList.toggle('hidden', !mistakeStorageWarning);
    document.getElementById('result-mistakes-btn').textContent = `Sổ câu sai (${pending})`;
}

function filteredMistakeItems() {
    const status = document.getElementById('mistake-status-filter').value;
    const subject = document.getElementById('mistake-subject-filter').value;
    const search = normalizedQuestionText(document.getElementById('mistake-search').value).toLocaleLowerCase('vi');
    return getMistakeBook().items.filter(item => {
        if (status === 'pending' && item.corrected) return false;
        if (status === 'corrected' && !item.corrected) return false;
        if (subject !== 'all' && mistakeSubject(item.question) !== subject) return false;
        if (search && !normalizedQuestionText([
            item.question.question_text, item.question.chapterName, item.question.topic
        ].join(' ')).toLocaleLowerCase('vi').includes(search)) return false;
        return true;
    }).sort((a, b) => b.lastWrongOrder - a.lastWrongOrder);
}

function plainMistakeText(value) {
    // The original question HTML is rendered in the regular review screen.
    // On the notebook cards, show a safe plain-text preview.
    const template = document.createElement('template');
    template.innerHTML = String(value ?? '').replace(/<br\s*\/?\s*>/gi, ' ');
    return normalizedQuestionText(template.content.textContent);
}

function renderMistakeBook() {
    updateMistakeSummary();
    const items = getMistakeBook().items;
    const pending = items.filter(item => !item.corrected).length;
    document.getElementById('mistake-total').textContent = String(items.length);
    document.getElementById('mistake-pending').textContent = String(pending);
    document.getElementById('mistake-corrected').textContent = String(items.length - pending);
    visibleMistakes = filteredMistakeItems();
    const list = document.getElementById('mistake-list');
    list.replaceChildren();
    document.getElementById('mistake-result-count').textContent = `${visibleMistakes.length} câu`;
    const practice = document.getElementById('mistake-practice-btn');
    const count = Math.min(visibleMistakes.length, MISTAKE_BATCH_SIZE);
    practice.disabled = count === 0;
    practice.textContent = count ? `Luyện lại ${count} câu` : 'Luyện lại';
    document.getElementById('mistake-resume-btn').classList.toggle(
        'hidden', !localStorage.getItem(`quiz_progress_${MISTAKE_PRACTICE_ID}`));
    if (visibleMistakes.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'glass-panel mistake-empty';
        empty.textContent = items.length === 0
            ? 'Chưa có câu sai. Hãy hoàn thành một đề để bắt đầu tạo sổ.'
            : 'Không có câu nào phù hợp với bộ lọc.';
        list.appendChild(empty);
    }
    visibleMistakes.slice(0, mistakeVisibleLimit).forEach((item, index) => {
        const q = item.question;
        const card = document.createElement('article');
        card.className = 'glass-panel mistake-item';
        const top = document.createElement('div');
        top.className = 'mistake-item-meta';
        const badge = document.createElement('span');
        badge.className = item.corrected ? 'mistake-status corrected' : 'mistake-status pending';
        badge.textContent = item.corrected ? 'Đã sửa' : 'Cần ôn';
        const misses = document.createElement('span');
        misses.textContent = `Sai ${item.wrongCount} lần`;
        top.append(badge, misses);
        const title = document.createElement('h3');
        title.textContent = plainMistakeText(q.question_text);
        const source = document.createElement('p');
        source.className = 'meta mistake-source';
        source.textContent = [q.chapterName, item.lastWrongDate ? `Sai lần cuối: ${item.lastWrongDate}` : ''].filter(Boolean).join(' · ');
        const view = document.createElement('button');
        view.type = 'button';
        view.className = 'btn-outline mistake-view-btn';
        view.textContent = 'Xem đáp án';
        view.onclick = () => viewMistake(index);
        card.append(top, title, source, view);
        list.appendChild(card);
    });
    document.getElementById('mistake-more-btn').classList.toggle('hidden', visibleMistakes.length <= mistakeVisibleLimit);
}

function showMistakeScreen(resetFilters = false) {
    closeQuestionList();
    clearInterval(state.timer);
    state.timer = null;
    state.activeQuizId = null;
    state.reviewMode = false;
    state.fromMistakes = false;
    state.mistakeSnapshotReview = false;
    renderedQuestion = null;
    renderedReviewMode = null;
    homeScreen.classList.add('hidden');
    quizScreen.classList.add('hidden');
    resultScreen.classList.add('hidden');
    document.getElementById('mistake-screen').classList.remove('hidden');
    if (resetFilters) {
        document.getElementById('mistake-status-filter').value = 'pending';
        document.getElementById('mistake-subject-filter').value = 'all';
        document.getElementById('mistake-search').value = '';
        mistakeVisibleLimit = 20;
    }
    renderMistakeBook();
    window.scrollTo(0, 0);
}

function returnFromQuiz() {
    if (state.fromMistakes) showMistakeScreen();
    else showHome();
}

function openMistakeQuiz() {
    state.fromMistakes = true;
    document.getElementById('mistake-screen').classList.add('hidden');
    homeScreen.classList.add('hidden');
    resultScreen.classList.add('hidden');
    quizScreen.classList.remove('hidden');
    renderedQuestion = null;
    renderedReviewMode = null;
    renderSideNav();
    if (!state.reviewMode) {
        submitBtn.classList.add('btn-success');
        submitBtn.textContent = 'Nộp bài ngay';
        submitBtn.onclick = endQuiz;
        document.getElementById('flag-btn').classList.remove('hidden');
        startTimer();
    }
    renderQuestion();
}

function viewMistake(index) {
    if (!visibleMistakes[index]) return;
    // Browse the filtered notebook and show the answer from the last incorrect attempt.
    state.selectedQuestions = visibleMistakes.map(item => item.question);
    state.userAnswers = Object.fromEntries(visibleMistakes.map((item, i) => [i, item.lastWrongAnswer]));
    state.currentQuestionIndex = index;
    state.navPage = Math.floor(index / state.pageSize);
    state.flaggedQuestions = new Set();
    state.checkedQuestions = new Set();
    state.reviewMode = true;
    state.mistakeSnapshotReview = true;
    state.activeQuizId = null;
    openMistakeQuiz();
}

function practiceMistakes(resume = false) {
    const progressKey = `quiz_progress_${MISTAKE_PRACTICE_ID}`;
    const saved = localStorage.getItem(progressKey);
    if (resume) {
        let data;
        try { data = JSON.parse(saved || 'null'); } catch (e) {}
        if (!data?.questions?.length) return;
        state.selectedQuestions = data.questions;
        state.userAnswers = data.userAnswers || {};
        state.flaggedQuestions = new Set(data.flaggedQuestions || []);
        state.checkedQuestions = new Set(data.checkedQuestions || []);
        state.currentQuestionIndex = Math.max(0, Math.min(data.currentIndex || 0, data.questions.length - 1));
        state.config.timeLimit = Number.isInteger(data.timeLimit) ? data.timeLimit : 0;
        document.getElementById('time-limit').value = String(state.config.timeLimit);
        state.timeRemaining = data.timeRemaining || 0;
        state.elapsedTime = data.elapsedTime || 0;
    } else {
        if (!visibleMistakes.length) return;
        if (saved && !confirm('Bạn có lượt ôn câu sai đang dở. Bắt đầu lượt mới sẽ thay thế tiến trình đó. Tiếp tục?')) return;
        localStorage.removeItem(progressKey);
        state.selectedQuestions = visibleMistakes.slice(0, MISTAKE_BATCH_SIZE).map(item => item.question);
        if (state.config.shuffleQuestions) state.selectedQuestions = shuffle(state.selectedQuestions);
        if (state.config.shuffleAnswers) state.selectedQuestions = state.selectedQuestions.map(q => ({ ...q, options: shuffle([...q.options]) }));
        state.userAnswers = {};
        state.flaggedQuestions = new Set();
        state.checkedQuestions = new Set();
        state.currentQuestionIndex = 0;
        state.timeRemaining = state.config.timeLimit * 60;
        state.elapsedTime = 0;
    }
    state.activeQuizId = MISTAKE_PRACTICE_ID;
    state.reviewMode = false;
    state.mistakeSnapshotReview = false;
    state.navPage = Math.floor(state.currentQuestionIndex / state.pageSize);
    openMistakeQuiz();
}

function setupMistakeBook() {
    document.getElementById('open-mistakes-btn').onclick = () => showMistakeScreen(true);
    document.getElementById('result-mistakes-btn').onclick = () => showMistakeScreen(true);
    document.getElementById('mistake-home-btn').onclick = showHome;
    ['mistake-status-filter', 'mistake-subject-filter', 'mistake-search'].forEach(id => {
        document.getElementById(id).addEventListener(id === 'mistake-search' ? 'input' : 'change', () => {
            mistakeVisibleLimit = 20;
            renderMistakeBook();
        });
    });
    document.getElementById('mistake-practice-btn').onclick = () => practiceMistakes(false);
    document.getElementById('mistake-resume-btn').onclick = () => practiceMistakes(true);
    document.getElementById('mistake-more-btn').onclick = () => {
        mistakeVisibleLimit += 20;
        renderMistakeBook();
    };
    window.addEventListener('storage', e => {
        if (e.key === MISTAKE_KEY && !mistakeStorageWarning) {
            mistakeBook = null;
            if (!document.getElementById('mistake-screen').classList.contains('hidden')) renderMistakeBook();
            else updateMistakeSummary();
        }
    });
    updateMistakeSummary();
}

init();


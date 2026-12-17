// js/ratingLogic.js
// Логика ранжирования через бинарный поиск и дуэли (без DOM и без физики)

export class RatingLogic {
  constructor() {
    this.rankedList = [];
    this.insertionTasks = [];
    this.logs = [];
  }

  reset() {
    this.rankedList = [];
    this.insertionTasks = [];
    this.logs = [];
    this._addLog("Сессия сброшена.");
  }

  _addLog(message) {
    const now = new Date();
    const time = now.toTimeString().slice(0, 8);
    this.logs.push(`[${time}] ${message}`);
  }

  _isInRankedOrQueue(characterId) {
    const id = String(characterId);
    if (this.rankedList.some((c) => String(c.id) === id)) return true;
    if (this.insertionTasks.some((t) => String(t.newbie.id) === id)) return true;
    return false;
  }

  registerNewcomer(character) {
    if (!character || character.id == null) {
      return { status: "invalid" };
    }

    const id = String(character.id);
    if (this._isInRankedOrQueue(id)) {
      character.isFavorite = true;
      return { status: "already_in_list", character };
    }

    character.isFavorite = true;
    character.wins = character.wins || 0;
    character.points = character.points ?? 0;

    if (this.rankedList.length === 0) {
      this._insertAt(character, 0);
      this._addLog(`${character.name} — первый в списке (#1).`);
      return { status: "first", character, rank: 1 };
    }

    const task = {
      newbie: character,
      minRank: 0,
      maxRank: this.rankedList.length - 1,
      duelsCount: 0
    };
    this.insertionTasks.push(task);
    this._addLog(
      `${character.name} вступает в борьбу. Диапазон: ${task.minRank}..${task.maxRank}`
    );

    return { status: "duel_queued", character, task };
  }

  getNextDuelPair(busyIds = new Set()) {
    for (const task of this.insertionTasks) {
      const newbieId = String(task.newbie.id);
      if (busyIds.has(newbieId)) continue;

      if (task.minRank > task.maxRank) {
        const finalIndex = Math.max(0, Math.min(this.rankedList.length, task.minRank));
        this._finalizeTask(task, finalIndex);
        continue;
      }

      const pivot = this.getPivotForTask(task);
      if (!pivot) {
        const finalIndex = Math.max(0, Math.min(this.rankedList.length, task.minRank));
        this._finalizeTask(task, finalIndex);
        continue;
      }

      const pivotId = String(pivot.id);
      if (busyIds.has(pivotId) || pivotId === newbieId) continue;

      return {
        task,
        newbie: task.newbie,
        pivot
      };
    }

    return null;
  }

  getPivotForTask(task) {
    if (!task || this.rankedList.length === 0) return null;
    const clampedMin = Math.max(0, task.minRank);
    const clampedMax = Math.min(this.rankedList.length - 1, task.maxRank);
    if (clampedMin > clampedMax) return null;

    const mid = Math.floor((clampedMin + clampedMax) / 2);
    return this.rankedList[mid] || null;
  }

  resolveDuel(winner, loser) {
    if (!winner || !loser) {
      return { status: "ignored" };
    }

    const winnerId = String(winner.id);
    const loserId = String(loser.id);

    winner.wins = (winner.wins || 0) + 1;

    const taskIndex = this.insertionTasks.findIndex((t) => {
      const newbieId = String(t.newbie.id);
      return newbieId === winnerId || newbieId === loserId;
    });

    if (taskIndex === -1) {
      return { status: "ignored" };
    }

    const task = this.insertionTasks[taskIndex];
    const newbie = task.newbie;
    const newbieId = String(newbie.id);
    const pivot = winnerId === newbieId ? loser : winner;
    const pivotIndex = this.rankedList.findIndex(
      (item) => String(item.id) === String(pivot.id)
    );

    if (pivotIndex === -1) {
      return { status: "ignored" };
    }

    task.duelsCount += 1;

    if (winnerId === newbieId) {
      task.maxRank = pivotIndex - 1;
      this._addLog(
        `${newbie.name} > ${pivot.name}. Диапазон: ${task.minRank}..${task.maxRank}`
      );
    } else {
      task.minRank = pivotIndex + 1;
      this._addLog(
        `${newbie.name} < ${pivot.name}. Диапазон: ${task.minRank}..${task.maxRank}`
      );
    }

    if (task.minRank > task.maxRank) {
      const finalIndex = Math.max(0, Math.min(this.rankedList.length, task.minRank));
      this._finalizeTask(task, finalIndex);
      return {
        status: "placed",
        character: newbie,
        rank: newbie.sessionScore
      };
    }

    return {
      status: "continue_duel",
      character: newbie,
      task
    };
  }

  _finalizeTask(task, finalIndex) {
    const idxInQueue = this.insertionTasks.indexOf(task);
    if (idxInQueue !== -1) {
      this.insertionTasks.splice(idxInQueue, 1);
    }
    this._insertAt(task.newbie, finalIndex);
    this._addLog(
      `${task.newbie.name} занял место #${task.newbie.sessionScore} (индекс ${finalIndex}).`
    );
  }

  _insertAt(character, index) {
    const safeIndex = Math.max(0, Math.min(this.rankedList.length, index));

    for (const task of this.insertionTasks) {
      if (task.minRank >= safeIndex) {
        task.minRank += 1;
      }
      if (task.maxRank >= safeIndex) {
        task.maxRank += 1;
      } else if (task.maxRank >= safeIndex - 1 && safeIndex > 0) {
        task.maxRank = Math.min(this.rankedList.length, task.maxRank + 1);
      }
    }

    this.rankedList.splice(safeIndex, 0, character);
    this._recalculateRanks();
  }

  _recalculateRanks() {
    for (let i = 0; i < this.rankedList.length; i++) {
      this.rankedList[i].sessionScore = i + 1;
      this.rankedList[i].isFavorite = true;
    }
  }

  calculatePointsForList(list) {
    const total = list.length;
    return list.map((char, idx) => {
      const rank = char.sessionScore || idx + 1;
      const t = total - idx;
      const scorePlus = total > 0 ? t / total : 0;
      const gainedScore = Math.round((1.0 + scorePlus) * 10) / 10;
      char.points = gainedScore;
      return {
        hero: char,
        rank,
        gainedScore
      };
    });
  }

  buildSessionResults() {
    const pendingTasks = [...this.insertionTasks].sort((a, b) => {
      if (a.minRank !== b.minRank) return a.minRank - b.minRank;
      return (b.newbie.wins || 0) - (a.newbie.wins || 0);
    });

    for (const task of pendingTasks) {
      const targetIdx = Math.max(0, Math.min(this.rankedList.length, task.minRank));
      this._finalizeTask(task, targetIdx);
    }

    this._recalculateRanks();
    const list = [...this.rankedList];
    this.calculatePointsForList(list);
    return list;
  }

  exportGlobalPayload(results, meta = {}) {
    return {
      fandom: meta.fandom || "genshin",
      durationSeconds: meta.durationSeconds ?? 0,
      submittedAt: new Date().toISOString(),
      entries: (results || []).map((c, idx) => ({
        id: c.id,
        name: c.name,
        rank: c.sessionScore || idx + 1,
        points: c.points ?? 0,
        wins: c.wins ?? 0
      }))
    };
  }
}
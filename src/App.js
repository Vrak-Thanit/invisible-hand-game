import React, { useEffect, useState, useRef } from 'react';
import { db } from './firebaseConfig';
import { secretNames } from './secretNames';
import { secretTokens } from './secretTokens';
import { 
  collection, 
  doc, 
  getDocs, 
  setDoc, 
  updateDoc, 
  onSnapshot,
  getDoc,
  deleteDoc
} from 'firebase/firestore';

// Styled components with inline styles
const Button = ({ children, onClick, disabled, className = "", style = {} }) => (
  <button 
    onClick={onClick} 
    disabled={disabled} 
    style={{
      padding: '8px 16px',
      backgroundColor: disabled ? '#9CA3AF' : '#3B82F6',
      color: 'white',
      borderRadius: '4px',
      border: 'none',
      cursor: disabled ? 'not-allowed' : 'pointer',
      fontSize: '14px',
      fontWeight: '500',
      ...style
    }}
  >
    {children}
  </button>
);

const Card = ({ children, className = "", style = {} }) => (
  <div style={{
    border: '1px solid #E5E7EB',
    borderRadius: '8px',
    padding: '16px',
    backgroundColor: 'white',
    boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)',
    ...style
  }}>
    {children}
  </div>
);

const Input = ({ placeholder, value, onChange, style = {}, type = "text" }) => (
  <input
    type={type}
    placeholder={placeholder}
    value={value}
    onChange={onChange}
    style={{
      border: '1px solid #D1D5DB',
      borderRadius: '4px',
      padding: '8px 12px',
      width: '100%',
      fontSize: '14px',
      ...style
    }}
  />
);

const Switch = ({ checked, onCheckedChange, label }) => (
  <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}>
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onCheckedChange(e.target.checked)}
      style={{ marginRight: '8px' }}
    />
    <span>{label}</span>
  </label>
);

const BarChart = ({ wealthVotes, knowledgeVotes, total }) => {
  const wealthPercentage = total > 0 ? (wealthVotes / total) * 100 : 0;
  const knowledgePercentage = total > 0 ? (knowledgeVotes / total) * 100 : 0;
  
  return (
    <div style={{ marginBottom: '16px' }}>
      <h4 style={{ marginBottom: '8px', fontSize: '16px', fontWeight: 'bold' }}>Vote Distribution</h4>
      <div style={{ display: 'flex', gap: '16px', alignItems: 'end', height: '120px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1 }}>
          <div style={{
            backgroundColor: '#EAB308',
            width: '60px',
            height: `${Math.max(wealthPercentage, 5)}px`,
            marginBottom: '8px',
            display: 'flex',
            alignItems: 'end',
            justifyContent: 'center',
            color: 'white',
            fontWeight: 'bold',
            fontSize: '12px',
            paddingBottom: '4px'
          }}>
            {wealthVotes}
          </div>
          <div style={{ fontSize: '14px', fontWeight: 'bold' }}>Wealth</div>
          <div style={{ fontSize: '12px', color: '#6B7280' }}>{wealthPercentage.toFixed(1)}%</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1 }}>
          <div style={{
            backgroundColor: '#10B981',
            width: '60px',
            height: `${Math.max(knowledgePercentage, 5)}px`,
            marginBottom: '8px',
            display: 'flex',
            alignItems: 'end',
            justifyContent: 'center',
            color: 'white',
            fontWeight: 'bold',
            fontSize: '12px',
            paddingBottom: '4px'
          }}>
            {knowledgeVotes}
          </div>
          <div style={{ fontSize: '14px', fontWeight: 'bold' }}>Knowledge</div>
          <div style={{ fontSize: '12px', color: '#6B7280' }}>{knowledgePercentage.toFixed(1)}%</div>
        </div>
      </div>
    </div>
  );
};

const Timer = ({ timeLeft, isActive }) => {
  const minutes = Math.floor(timeLeft / 60);
  const seconds = timeLeft % 60;
  
  return (
    <div style={{
      fontSize: '24px',
      fontWeight: 'bold',
      color: timeLeft <= 30 ? '#DC2626' : timeLeft <= 60 ? '#F59E0B' : '#10B981',
      textAlign: 'center',
      marginBottom: '16px'
    }}>
      {isActive ? `Time Left: ${minutes}:${seconds.toString().padStart(2, '0')}` : 'Timer Stopped'}
    </div>
  );
};

export default function App() {
  const [players, setPlayers] = useState([]);
  const [loading, setLoading] = useState(true);
  
  // Local UI state
  const [gameMasterAuth, setGameMasterAuth] = useState(false);
  const [gameMasterInput, setGameMasterInput] = useState('');
  const [inputs, setInputs] = useState({});
  const [currentPlayer, setCurrentPlayer] = useState(null); // Track who is currently logged in

  const handleLogout = () => {
    setCurrentPlayer(null);
    console.log('Player logged out');
  };
  
  // Game state from Firebase
  const [gameState, setGameState] = useState({
    round: 0,
    timerActive: false,
    timeLeft: 300,
    timerDuration: 300,
    showReal: false,
    hideResultsUntilComplete: true,
    showRealTimeVoting: false,
    showVoteChart: true,
    votes: {},
    auth: {},
    results: null,
    votingHistory: []
  });

  const GAME_MASTER_CODE = 'MASTER123';
  const GAME_ID = 'current-game';
  const timerRef = useRef(null);

  // Initialize game and set up real-time listeners
  useEffect(() => {
    initializeGame();
    setupRealtimeListeners();
  }, []);

  // Timer effect - only runs on game master's browser
  useEffect(() => {
    if (gameMasterAuth && gameState.timerActive && gameState.timeLeft > 0) {
      timerRef.current = setTimeout(async () => {
        const newTimeLeft = gameState.timeLeft - 1;
        await updateGameState({ timeLeft: newTimeLeft });
        
        // Auto-submit when timer ends
        if (newTimeLeft === 0) {
          await updateGameState({ timerActive: false });
          if (Object.keys(gameState.votes).length > 0) {
            handleSubmitRound();
          }
        }
      }, 1000);
    }
    return () => clearTimeout(timerRef.current);
  }, [gameMasterAuth, gameState.timerActive, gameState.timeLeft]);

  const initializeGame = async () => {
    try {
      // Initialize players
      const playersCol = collection(db, 'players');
      const playersSnap = await getDocs(playersCol);
      
      if (playersSnap.empty) {
        // Create players for the first time
        for (const p of secretNames) {
          await setDoc(doc(db, 'players', p.alias), { ...p, total: 0 });
        }
        setPlayers(secretNames.map(p => ({ ...p, total: 0 })));
      } else {
        setPlayers(playersSnap.docs.map(d => d.data()));
      }

      // Initialize game state if it doesn't exist
      const gameDoc = doc(db, 'games', GAME_ID);
      const gameSnap = await getDoc(gameDoc);
      
      if (!gameSnap.exists()) {
        const initialGameState = {
          round: 0,
          timerActive: false,
          timeLeft: 300,
          timerDuration: 300,
          showReal: false,
          hideResultsUntilComplete: true,
          showRealTimeVoting: false,
          showVoteChart: true,
          votes: {},
          auth: {},
          results: null,
          votingHistory: [],
          lastUpdated: Date.now()
        };
        await setDoc(gameDoc, initialGameState);
      }
      
      setLoading(false);
    } catch (error) {
      console.error("Error initializing game:", error);
      setLoading(false);
    }
  };

  const setupRealtimeListeners = () => {
    // Listen to game state changes
    const gameDoc = doc(db, 'games', GAME_ID);
    const unsubscribeGame = onSnapshot(gameDoc, (doc) => {
      if (doc.exists()) {
        const data = doc.data();
        setGameState(data);
      }
    });

    // Listen to player score changes
    const playersCol = collection(db, 'players');
    const unsubscribePlayers = onSnapshot(playersCol, (snapshot) => {
      const updatedPlayers = snapshot.docs.map(doc => doc.data());
      setPlayers(updatedPlayers);
    });

    // Cleanup function
    return () => {
      unsubscribeGame();
      unsubscribePlayers();
    };
  };

  const updateGameState = async (updates) => {
    try {
      const gameDoc = doc(db, 'games', GAME_ID);
      await updateDoc(gameDoc, {
        ...updates,
        lastUpdated: Date.now()
      });
    } catch (error) {
      console.error("Error updating game state:", error);
    }
  };

  // ============ PLAYER REINITIALIZATION FUNCTION ============
  const reinitializePlayers = async () => {
    if (!window.confirm(
      "⚠️ WARNING: This will completely replace all players with your updated secretNames file.\n\n" +
      "This will:\n" +
      "• Delete all existing players and their scores\n" +
      "• Create new players from your secretNames file\n" +
      "• Reset the entire game state\n" +
      "• Clear all voting history\n\n" +
      "Are you sure you want to continue?"
    )) {
      return;
    }

    try {
      console.log("Starting player reinitialization...");
      
      // Step 1: Delete all existing players
      const playersCol = collection(db, 'players');
      const playersSnap = await getDocs(playersCol);
      
      console.log(`Deleting ${playersSnap.docs.length} existing players...`);
      const deletePromises = playersSnap.docs.map(doc => deleteDoc(doc.ref));
      await Promise.all(deletePromises);
      
      // Step 2: Create new players from secretNames
      console.log("Creating new players from secretNames...");
      for (const p of secretNames) {
        await setDoc(doc(db, 'players', p.alias), { ...p, total: 0 });
      }
      
      // Step 3: Reset game state completely
      console.log("Resetting game state...");
      await updateGameState({
        round: 0,
        votes: {},
        auth: {},
        results: null,
        timerActive: false,
        timeLeft: gameState.timerDuration,
        votingHistory: []
      });
      
      // Step 4: Update local state
      setPlayers(secretNames.map(p => ({ ...p, total: 0 })));
      setCurrentPlayer(null);
      setInputs({});
      
      console.log("Player reinitialization completed successfully!");
      alert(`✅ Success! Players reinitialized.\n\nOld players: deleted\nNew players: ${secretNames.length} created\nGame state: reset\n\nYour updated secretNames are now active!`);
      
    } catch (error) {
      console.error("Error reinitializing players:", error);
      alert(`❌ Error reinitializing players: ${error.message}\n\nPlease try again or check the console for details.`);
    }
  };

  // ============ GAME MASTER FUNCTIONS ============
  const authenticateGameMaster = () => {
    if (gameMasterInput === GAME_MASTER_CODE) {
      setGameMasterAuth(true);
      setGameMasterInput('');
    } else {
      alert('Invalid Game Master code');
    }
  };

  const autoFillAllCodes = async () => {
    const newAuth = {};
    players.forEach(p => {
      newAuth[p.alias] = true;
    });
    await updateGameState({ auth: newAuth });
  };

  const simulateVoting = async (scenario) => {
    const newVotes = {};
    
    switch(scenario) {
      case 'all-wealth':
        players.forEach(p => newVotes[p.alias] = 'Wealth');
        break;
      case 'all-knowledge':
        players.forEach(p => newVotes[p.alias] = 'Knowledge');
        break;
      case 'majority-wealth':
        players.forEach((p, index) => {
          newVotes[p.alias] = index < Math.ceil(players.length * 0.7) ? 'Wealth' : 'Knowledge';
        });
        break;
      case 'majority-knowledge':
        players.forEach((p, index) => {
          newVotes[p.alias] = index < 1 ? 'Wealth' : 'Knowledge';
        });
        break;
      case 'half-half':
        players.forEach((p, index) => {
          newVotes[p.alias] = index < Math.floor(players.length / 2) ? 'Wealth' : 'Knowledge';
        });
        break;
      case 'extreme-wealth':
        players.forEach((p, index) => {
          newVotes[p.alias] = index < Math.ceil(players.length * 0.9) ? 'Wealth' : 'Knowledge';
        });
        break;
    }
    await updateGameState({ votes: newVotes });
  };

  const resetRound = async () => {
    await updateGameState({
      votes: {},
      auth: {},
      results: null,
      timerActive: false,
      timeLeft: gameState.timerDuration
    });
    setCurrentPlayer(null);
  };

  const resetGame = async () => {
    try {
      // Reset game state
      await updateGameState({
        round: 0,
        votes: {},
        auth: {},
        results: null,
        timerActive: false,
        timeLeft: gameState.timerDuration,
        votingHistory: []
      });
      
      // Reset all player scores to exactly 0
      const batch = [];
      for (const player of players) {
        batch.push(updateDoc(doc(db, 'players', player.alias), { total: 0 }));
      }
      
      // Wait for all updates to complete
      await Promise.all(batch);
      
      setCurrentPlayer(null);
      console.log("Game reset completed - all scores should be 0");
    } catch (error) {
      console.error("Error resetting game:", error);
      alert("Error resetting game. Please try again.");
    }
  };

  // ============ DATA EXPORT FUNCTIONS ============
  const downloadGameData = () => {
    try {
      const history = getSafeVotingHistory();
      if (history.length === 0) {
        alert("No game data to download. Play at least one round first.");
        return;
      }

      // Create CSV content
      let csvContent = "";
      
      // Header row
      const maxRounds = history.length;
      let headerRow = "Student Name,Student Alias";
      for (let i = 1; i <= maxRounds; i++) {
        headerRow += `,Round ${i}`;
      }
      csvContent += headerRow + "\n";
      
      // Student data rows
      players.forEach(player => {
        let row = `"${player.real}","${player.alias}"`;
        for (let i = 1; i <= maxRounds; i++) {
          const roundData = history.find(h => h.round === i);
          const choice = roundData?.votes[player.alias] || "No Vote";
          row += `,"${choice}"`;
        }
        csvContent += row + "\n";
      });
      
      // Add empty row
      csvContent += "\n";
      
      // Summary rows
      csvContent += "ROUND SUMMARY\n";
      csvContent += "Round,Total Voters,Non-Voters,Wealth Count,Wealth %,Knowledge Count,Knowledge %,Special Case\n";
      
      history.forEach(roundData => {
        const { round, results } = roundData;
        const wealthPercent = (results.wealthPercentage * 100).toFixed(1);
        const knowledgePercent = (results.knowledgePercentage * 100).toFixed(1);
        const nonVoters = results.nonVoters || 0;
        
        let specialCase = "Normal";
        if (results.isPerfectCooperation) {
          specialCase = "Perfect Cooperation (100% Knowledge)";
        } else if (results.isMinorityBonus) {
          specialCase = "Minority Bonus (≥90% Knowledge)";
        } else if (results.wealthPercentage > 0.8) {
          specialCase = "Greed Penalty (>80% Wealth)";
        }
        
        csvContent += `Round ${round},${results.tot},${nonVoters},${results.numW},${wealthPercent}%,${results.numK},${knowledgePercent}%,"${specialCase}"\n`;
      });
      
      // Add timestamp
      csvContent += `\nExported on: ${new Date().toLocaleString()}\n`;
      csvContent += `Game Master: ${gameMasterAuth ? 'Authenticated' : 'Not Authenticated'}\n`;
      
      // Create and download file
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement("a");
      const url = URL.createObjectURL(blob);
      link.setAttribute("href", url);
      link.setAttribute("download", `wealth_vs_knowledge_game_data_${new Date().toISOString().split('T')[0]}.csv`);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      
      console.log("Game data downloaded successfully");
    } catch (error) {
      console.error("Error downloading game data:", error);
      alert("Error downloading game data. Please try again.");
    }
  };

  const previewGameData = () => {
    const history = getSafeVotingHistory();
    if (history.length === 0) {
      alert("No game data to preview. Play at least one round first.");
      return;
    }

    let preview = "GAME DATA PREVIEW\n\n";
    
    // Show rounds summary
    preview += "ROUNDS PLAYED:\n";
    history.forEach(roundData => {
      const { round, results } = roundData;
      preview += `Round ${round}: ${results.numW} Wealth (${(results.wealthPercentage * 100).toFixed(1)}%), ${results.numK} Knowledge (${(results.knowledgePercentage * 100).toFixed(1)}%)\n`;
      if (results.nonVoters > 0) {
        preview += `  Non-voters: ${results.nonVoters} (penalty: -1 each)\n`;
      }
    });
    
    preview += "\nFirst few student choices:\n";
    players.slice(0, 5).forEach(player => {
      let choices = `${player.real} (${player.alias}): `;
      history.forEach((roundData, index) => {
        const choice = roundData.votes[player.alias] || "No Vote";
        choices += `R${index + 1}=${choice}, `;
      });
      preview += choices.slice(0, -2) + "\n";
    });
    
    if (players.length > 5) {
      preview += `... and ${players.length - 5} more students\n`;
    }
    
    preview += "\nClick 'Download Game Data' to get the complete CSV file.";
    
    alert(preview);
  };

  const startTimer = async () => {
    await updateGameState({
      timeLeft: gameState.timerDuration,
      timerActive: true
    });
  };

  const stopTimer = async () => {
    await updateGameState({ timerActive: false });
  };

  const updateDisplaySetting = async (setting, value) => {
    await updateGameState({ [setting]: value });
  };

  // ============ PLAYER AUTHENTICATION ============
  const handleAuth = async (alias) => {
    if (inputs[alias] === secretTokens[alias]) {
      const newAuth = { ...gameState.auth, [alias]: true };
      await updateGameState({ auth: newAuth });
      setInputs(prev => ({ ...prev, [alias]: '' }));
      setCurrentPlayer(alias); // Set this player as currently logged in
      console.log(`Player ${alias} logged in successfully`);
    } else {
      alert('Invalid code for ' + alias);
    }
  };

  // ============ VOTING FUNCTIONS ============
  const handleVote = async (alias, choice) => {
    // Check if the current player is trying to vote for themselves
    if (currentPlayer !== alias) {
      alert(`You can only vote for yourself! You are logged in as ${currentPlayer || 'no one'}. Please logout and login as ${alias} to vote.`);
      return;
    }
    
    const newVotes = { ...gameState.votes, [alias]: choice };
    await updateGameState({ votes: newVotes });
    console.log(`${alias} voted for ${choice}`);
  };

  const handleSubmitRound = async () => {
    const votedPlayers = Object.keys(gameState.votes);
    const nonVoters = players.filter(p => !gameState.votes[p.alias]);
    const numW = votedPlayers.filter(a => gameState.votes[a] === 'Wealth').length;
    const numK = votedPlayers.filter(a => gameState.votes[a] === 'Knowledge').length;
    const tot = votedPlayers.length;
    const knowledgePercentage = tot > 0 ? numK / tot : 0;
    const wealthPercentage = tot > 0 ? numW / tot : 0;
    const payoffs = {};
    
    console.log(`\n=== ROUND ${gameState.round + 1} SCORING ===`);
    console.log(`Votes: ${numK} Knowledge (${(knowledgePercentage * 100).toFixed(1)}%), ${numW} Wealth (${(wealthPercentage * 100).toFixed(1)}%)`);
    console.log(`Total voters: ${tot}, Non-voters: ${nonVoters.length}`);
    
    // Check for special cases
    if (knowledgePercentage === 1.0 && tot > 0) {
      console.log("🎯 SPECIAL CASE: Perfect Cooperation (100% Knowledge)");
    } else if (knowledgePercentage >= 0.9 && tot > 0) {
      console.log("💰 SPECIAL CASE: Minority Bonus (≥90% Knowledge)");
    } else if (wealthPercentage > 0.8 && tot > 0) {
      console.log("⚠️ SPECIAL CASE: Greed Penalty (>80% Wealth)");
    } else {
      console.log("📊 NORMAL SCORING");
    }
    
    // Calculate payoffs for ALL players (including non-voters)
    players.forEach(p => {
      if (gameState.votes[p.alias]) {
        // Player voted - calculate their score
        const choice = gameState.votes[p.alias];
        let score = 0;
        
        // Special case: Everyone who voted chose knowledge
        if (numK === tot && numW === 0 && tot > 0) {
          score = 1.5;
          console.log(`${p.alias}: Perfect cooperation - 1.5 points`);
        }
        // Special case: 90% or more who voted chose knowledge
        else if (knowledgePercentage >= 0.9 && choice === 'Wealth' && tot > 0) {
          score = 3;
          console.log(`${p.alias}: Minority wealth bonus - 3 points (${(knowledgePercentage * 100).toFixed(1)}% knowledge)`);
        }
        else if (knowledgePercentage >= 0.9 && choice === 'Knowledge' && tot > 0) {
          score = knowledgePercentage;
          console.log(`${p.alias}: High knowledge scenario - ${score.toFixed(2)} points`);
        }
        // Normal scoring
        else if (tot > 0) {
          if (choice === 'Wealth') {
            score = 0.5 + knowledgePercentage;
            console.log(`${p.alias}: Normal wealth - ${score.toFixed(2)} points (0.5 + ${knowledgePercentage.toFixed(2)})`);
          } else {
            score = knowledgePercentage;
            console.log(`${p.alias}: Normal knowledge - ${score.toFixed(2)} points`);
          }
        }
        
        // Penalty: If more than 80% of voters choose wealth
        if (wealthPercentage > 0.8 && tot > 0) {
          score -= 2;
          console.log(`${p.alias}: Greed penalty applied - minus 2 points`);
        }
        
        payoffs[p.alias] = score;
      } else {
        // Player didn't vote - penalty of -1 point (FIXED!)
        payoffs[p.alias] = -1;
        console.log(`${p.alias}: No vote penalty - minus 1 point`);
      }
    });
    
    // Update player totals in database
    for (const player of players) {
      const newTotal = player.total + (payoffs[player.alias] || 0);
      await updateDoc(doc(db, 'players', player.alias), { total: newTotal });
    }
    
    // Update game state with results
    const results = { 
      payoffs, 
      numW, 
      numK, 
      tot, 
      knowledgePercentage, 
      wealthPercentage,
      nonVoters: nonVoters.length,
      isMinorityBonus: knowledgePercentage >= 0.9 && knowledgePercentage < 1.0 && tot > 0,
      isPerfectCooperation: knowledgePercentage === 1.0 && tot > 0
    };
    
    // Add this round to voting history
    const roundHistory = {
      round: gameState.round + 1,
      votes: { ...gameState.votes },
      results: results,
      timestamp: new Date().toISOString()
    };
    
    const updatedHistory = [...(gameState.votingHistory || []), roundHistory];
    
    await updateGameState({
      results,
      round: gameState.round + 1,
      votes: {},
      auth: {},
      timerActive: false,
      timeLeft: gameState.timerDuration,
      votingHistory: updatedHistory
    });
    
    // Clear current player so they need to re-login for next round
    setCurrentPlayer(null);
  };

  // ============ UTILITY FUNCTIONS ============
  const getVoteCounts = () => {
    const safeVotes = getSafeVotes();
    const wealthVotes = Object.values(safeVotes).filter(v => v === 'Wealth').length;
    const knowledgeVotes = Object.values(safeVotes).filter(v => v === 'Knowledge').length;
    return { wealthVotes, knowledgeVotes, total: wealthVotes + knowledgeVotes };
  };

  const shouldShowVoteResult = (alias) => {
    const safeVotes = getSafeVotes();
    if (!safeVotes[alias]) return false;
    if (gameState.showRealTimeVoting) return true;
    if (gameState.hideResultsUntilComplete && Object.keys(safeVotes).length < players.length) return false;
    return true;
  };

  const canSubmit = () => {
    return gameState.votes && Object.keys(gameState.votes).length > 0;
  };

  const getSafeVotingHistory = () => {
    return gameState.votingHistory || [];
  };

  const getSafeVotes = () => {
    return gameState.votes || {};
  };

  const getSafeAuth = () => {
    return gameState.auth || {};
  };

  if (loading) {
    return (
      <div style={{ 
        display: 'flex', 
        justifyContent: 'center', 
        alignItems: 'center', 
        height: '100vh',
        fontSize: '18px' 
      }}>
        Loading game...
      </div>
    );
  }

  return (
    <div style={{ padding: '24px', maxWidth: '1400px', margin: '0 auto', fontFamily: 'Arial, sans-serif' }}>
      <h1 style={{ fontSize: '32px', fontWeight: 'bold', marginBottom: '24px', textAlign: 'center' }}>
        Wealth vs Knowledge Game - Round {gameState.round}
        {gameState.round > 0 && (
          <div style={{ fontSize: '18px', color: '#059669', marginTop: '8px' }}>
            🗳️ VOTING PHASE - Choose Wealth or Knowledge
          </div>
        )}
      </h1>

      {/* TIMER - VISIBLE TO ALL PLAYERS */}
      {(gameState.timerActive || gameState.timeLeft < gameState.timerDuration) && (
        <div style={{ marginBottom: '24px', textAlign: 'center' }}>
          <Timer timeLeft={gameState.timeLeft} isActive={gameState.timerActive} />
        </div>
      )}

      {/* CONNECTION STATUS */}
      <div style={{ 
        marginBottom: '16px', 
        padding: '12px', 
        backgroundColor: currentPlayer ? '#D1FAE5' : '#F0F9FF', 
        borderRadius: '6px', 
        textAlign: 'center',
        fontSize: '14px',
        color: currentPlayer ? '#059669' : '#0369A1',
        border: currentPlayer ? '2px solid #059669' : '1px solid #0369A1'
      }}>
        🔄 Connected to live game - {players.length} players registered
        {currentPlayer ? (
          <div style={{ marginTop: '8px' }}>
            <div style={{ fontSize: '16px', fontWeight: 'bold' }}>
              👤 Logged in as: {gameState.showReal ? players.find(p => p.alias === currentPlayer)?.real : currentPlayer}
            </div>
            <div style={{ fontSize: '12px', color: '#059669', marginTop: '4px' }}>
              You can only vote for yourself. Others cannot vote for you while you're logged in.
            </div>
            <button 
              onClick={handleLogout}
              style={{ 
                marginTop: '8px',
                padding: '4px 12px', 
                fontSize: '12px', 
                backgroundColor: '#DC2626', 
                color: 'white', 
                border: 'none', 
                borderRadius: '4px',
                cursor: 'pointer'
              }}
            >
              Logout
            </button>
          </div>
        ) : (
          <div style={{ marginTop: '4px', fontSize: '12px' }}>
            Login with your personal code to vote
          </div>
        )}
      </div>

      {/* GAME MASTER AUTHENTICATION */}
      {!gameMasterAuth ? (
        <Card style={{ marginBottom: '24px', backgroundColor: '#FEF3C7' }}>
          <h3 style={{ marginBottom: '12px', fontSize: '18px' }}>Game Master Access</h3>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <Input
              placeholder="Enter Game Master Code"
              type="password"
              value={gameMasterInput}
              onChange={e => setGameMasterInput(e.target.value)}
              style={{ maxWidth: '250px' }}
            />
            <Button onClick={authenticateGameMaster} style={{ backgroundColor: '#F59E0B' }}>
              Authenticate
            </Button>
          </div>
        </Card>
      ) : (
        /* GAME MASTER CONTROLS */
        <Card style={{ marginBottom: '24px', backgroundColor: '#FEE2E2', border: '2px solid #DC2626' }}>
          <h3 style={{ fontSize: '18px', fontWeight: 'bold', color: '#DC2626', marginBottom: '16px' }}>
            🎮 Game Master Controls
          </h3>
          
          {/* PLAYER MANAGEMENT - NEW SECTION */}
          <div style={{ marginBottom: '16px', padding: '12px', backgroundColor: 'white', borderRadius: '6px', border: '2px solid #7C3AED' }}>
            <h4 style={{ marginBottom: '8px', fontSize: '16px', fontWeight: 'bold', color: '#7C3AED' }}>👥 Player Management</h4>
            <div style={{ marginBottom: '8px', fontSize: '14px', color: '#6B7280' }}>
              Current players loaded from: {players.length > 0 ? 'Database' : 'secretNames file'}
            </div>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '8px' }}>
              <Button 
                onClick={reinitializePlayers}
                style={{ backgroundColor: '#7C3AED', color: 'white' }}
              >
                🔄 Reload Players from secretNames
              </Button>
              <div style={{ fontSize: '12px', color: '#6B7280' }}>
                Updates players with your latest secretNames file
              </div>
            </div>
            <div style={{ 
              padding: '8px', 
              backgroundColor: '#F0F9FF', 
              borderRadius: '4px', 
              fontSize: '12px', 
              color: '#0369A1',
              border: '1px solid #BAE6FD'
            }}>
              💡 <strong>Use this when:</strong> You've updated your secretNames.js file with new player names and want them to appear in the game. 
              This will completely replace all existing players and reset the game.
            </div>
          </div>
          
          {/* Timer Controls */}
          <div style={{ marginBottom: '16px', padding: '12px', backgroundColor: 'white', borderRadius: '6px' }}>
            <h4 style={{ marginBottom: '8px', fontSize: '16px', fontWeight: 'bold' }}>Timer Controls</h4>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '8px' }}>
              <Input
                type="number"
                value={gameState.timerDuration / 60}
                onChange={e => updateGameState({ timerDuration: Math.max(1, e.target.value) * 60 })}
                style={{ width: '80px' }}
              />
              <span>minutes</span>
              <Button onClick={startTimer} style={{ backgroundColor: '#10B981' }}>Start Timer</Button>
              <Button onClick={stopTimer} style={{ backgroundColor: '#DC2626' }}>Stop Timer</Button>
            </div>
          </div>

          {/* Display Controls */}
          <div style={{ marginBottom: '16px', padding: '12px', backgroundColor: 'white', borderRadius: '6px' }}>
            <h4 style={{ marginBottom: '8px', fontSize: '16px', fontWeight: 'bold' }}>Display Controls</h4>
            <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
              <Switch 
                checked={gameState.showReal} 
                onCheckedChange={value => updateDisplaySetting('showReal', value)} 
                label="Show Real Names" 
              />
              <Switch 
                checked={gameState.hideResultsUntilComplete} 
                onCheckedChange={value => updateDisplaySetting('hideResultsUntilComplete', value)} 
                label="Hide Results Until All Vote" 
              />
              <Switch 
                checked={gameState.showRealTimeVoting} 
                onCheckedChange={value => updateDisplaySetting('showRealTimeVoting', value)} 
                label="Show Real-Time Voting" 
              />
              <Switch 
                checked={gameState.showVoteChart} 
                onCheckedChange={value => updateDisplaySetting('showVoteChart', value)} 
                label="Show Vote Chart" 
              />
            </div>
          </div>

          {/* Quick Actions */}
          <div style={{ marginBottom: '16px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '8px' }}>
            <Button onClick={autoFillAllCodes} style={{ backgroundColor: '#8B5CF6' }}>
              Auto-Fill All Codes
            </Button>
            <Button 
              onClick={() => simulateVoting('all-wealth')}
              style={{ backgroundColor: '#EAB308' }}
            >
              All Vote Wealth
            </Button>
            <Button 
              onClick={() => simulateVoting('all-knowledge')}
              style={{ backgroundColor: '#10B981' }}
            >
              All Vote Knowledge
            </Button>
            <Button 
              onClick={() => simulateVoting('majority-knowledge')}
              style={{ backgroundColor: '#059669' }}
            >
              95% Knowledge (Bonus)
            </Button>
            <Button 
              onClick={() => simulateVoting('extreme-wealth')}
              style={{ backgroundColor: '#DC2626' }}
            >
              90% Wealth (Penalty)
            </Button>
            <Button 
              onClick={async () => {
                // Test non-voting penalty: auto-fill codes but only half vote
                const newAuth = {};
                const newVotes = {};
                players.forEach((p, index) => {
                  newAuth[p.alias] = true;
                  if (index < Math.floor(players.length / 2)) {
                    newVotes[p.alias] = index % 2 === 0 ? 'Wealth' : 'Knowledge';
                  }
                  // Other half don't vote (should get -1 penalty)
                });
                await updateGameState({ auth: newAuth, votes: newVotes });
              }}
              style={{ backgroundColor: '#7C2D12' }}
            >
              Test Non-Voting Penalty
            </Button>
            <Button onClick={resetRound} style={{ backgroundColor: '#6B7280' }}>
              Reset Round
            </Button>
            <Button onClick={resetGame} style={{ backgroundColor: '#991B1B' }}>
              Reset Game to 0
            </Button>
            <Button 
              onClick={handleSubmitRound}
              disabled={!canSubmit()}
              style={{ backgroundColor: '#059669' }}
            >
              Force Submit Round ({Object.keys(gameState.votes).length}/{players.length} votes)
            </Button>
          </div>

          {/* Data Export Controls */}
          <div style={{ marginBottom: '16px', padding: '12px', backgroundColor: 'white', borderRadius: '6px' }}>
            <h4 style={{ marginBottom: '8px', fontSize: '16px', fontWeight: 'bold' }}>📊 Data Export & Analysis</h4>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '8px' }}>
              <Button 
                onClick={previewGameData} 
                style={{ backgroundColor: '#3B82F6' }}
                disabled={getSafeVotingHistory().length === 0}
              >
                Preview Data
              </Button>
              <Button 
                onClick={downloadGameData} 
                style={{ backgroundColor: '#059669' }}
                disabled={getSafeVotingHistory().length === 0}
              >
                📥 Download CSV
              </Button>
              <span style={{ fontSize: '14px', color: '#6B7280' }}>
                {getSafeVotingHistory().length} rounds recorded
              </span>
            </div>
            <p style={{ fontSize: '12px', color: '#6B7280', margin: 0 }}>
              Download includes: Student choices by round, round summaries, percentages, special cases, and non-voting penalties
            </p>
          </div>

          {/* Debug Controls */}
          <div style={{ display: 'flex', gap: '8px' }}>
            <Button 
              onClick={() => {
                console.log("Current Game State:", gameState);
                console.log("Current Players:", players);
                console.log("Voting History:", getSafeVotingHistory());
                console.log("Current Player Logged In:", currentPlayer);
                const nonVoters = players.filter(p => !getSafeVotes()[p.alias]).map(p => p.alias);
                alert(`Debug Info:\nRound: ${gameState.round}\nVotes: ${Object.keys(getSafeVotes()).length}/${players.length}\nAuth: ${Object.keys(getSafeAuth()).length}/${players.length}\nCurrent Player: ${currentPlayer || 'None'}\nNon-voters: ${nonVoters.join(', ') || 'None'}\nHistory: ${getSafeVotingHistory().length} rounds\nCheck console for details`);
              }} 
              style={{ backgroundColor: '#6366F1' }}
            >
              Debug Info
            </Button>
          </div>
        </Card>
      )}

      {/* GAME INSTRUCTIONS */}
      <Card style={{ marginBottom: '24px', backgroundColor: '#F0F9FF' }}>
        <h3 style={{ fontSize: '18px', fontWeight: 'bold', marginBottom: '12px' }}>📊 How to Play & Scoring</h3>
        <div style={{ fontSize: '14px', lineHeight: '1.6' }}>
          <div style={{ marginBottom: '12px', padding: '12px', backgroundColor: '#DBEAFE', borderRadius: '4px' }}>
            <strong>🔐 Player Security:</strong><br/>
            • Each player must log in with their own unique code<br/>
            • You can only vote for yourself (prevents cheating)<br/>
            • Your login status is shown at the top of the page<br/>
            • Click "Logout" to let another player use the same device
          </div>
          
          <p><strong>Scoring System: Knowledge contributes to team bonus!</strong></p>
          <ul style={{ marginLeft: '20px', marginTop: '8px' }}>
            <li><strong>Choose Wealth:</strong> 0.5 base points + knowledge bonus</li>
            <li><strong>Choose Knowledge:</strong> 0 base points + knowledge bonus</li>
            <li><strong>Knowledge Bonus:</strong> Everyone gets % of people who chose knowledge</li>
          </ul>
          <div style={{ marginTop: '12px', padding: '12px', backgroundColor: '#DBEAFE', borderRadius: '4px' }}>
            <strong>Examples:</strong><br/>
            • 60% choose Knowledge → Everyone gets +0.6 bonus<br/>
            • You pick Wealth, 60% pick Knowledge → Score: 0.5 + 0.6 = 1.1<br/>
            • You pick Knowledge, 60% pick Knowledge → Score: 0 + 0.6 = 0.6<br/>
          </div>
          <div style={{ marginTop: '8px', padding: '12px', backgroundColor: '#D1FAE5', borderRadius: '4px' }}>
            <strong>🎯 Special Bonuses:</strong><br/>
            • <strong>100% choose Knowledge:</strong> Everyone gets 1.5 points!<br/>
            • <strong>90%+ choose Knowledge:</strong> Wealth choosers get 3 points!<br/>
          </div>
          <div style={{ marginTop: '8px', padding: '12px', backgroundColor: '#FEE2E2', borderRadius: '4px' }}>
            <strong>⚠️ Penalties:</strong><br/>
            • <strong>Don't vote:</strong> Lose 1 point!<br/>
            • <strong>More than 80% choose Wealth:</strong> Everyone loses 2 points!<br/>
          </div>
        </div>
      </Card>

      {/* CURRENT VOTE STATUS */}
      {gameState.showVoteChart && Object.keys(getSafeVotes()).length > 0 && (
        <Card style={{ marginBottom: '24px' }}>
          <BarChart {...getVoteCounts()} />
        </Card>
      )}

      {/* PLAYER CARDS */}
      <div style={{ 
        display: 'grid', 
        gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', 
        gap: '16px', 
        marginBottom: '24px' 
      }}>
        {players.map(p => {
          const isCurrentPlayer = currentPlayer === p.alias;
          const isAuthenticated = gameState.auth[p.alias];
          const hasVoted = gameState.votes[p.alias];
          
          return (
            <Card 
              key={p.alias}
              style={{
                backgroundColor: isCurrentPlayer ? '#EBF8FF' : 'white',
                border: isCurrentPlayer ? '2px solid #3B82F6' : '1px solid #E5E7EB'
              }}
            >
              <h2 style={{ 
                fontWeight: 'bold', 
                fontSize: '18px', 
                marginBottom: '12px', 
                textAlign: 'center',
                color: isCurrentPlayer ? '#1E40AF' : '#000'
              }}>
                {gameState.showReal ? p.real : p.alias}
                {isCurrentPlayer && <div style={{ fontSize: '12px', color: '#3B82F6' }}>← You are logged in</div>}
              </h2>
              
              {!isAuthenticated ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <Input
                    placeholder="Enter your code"
                    type="password"
                    value={inputs[p.alias] || ''}
                    onChange={e => setInputs(i => ({...i, [p.alias]: e.target.value}))}
                  />
                  <Button onClick={() => handleAuth(p.alias)}>
                    Login & Unlock Vote
                  </Button>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ textAlign: 'center', fontSize: '14px', color: '#10B981', marginBottom: '8px' }}>
                    ✓ Authenticated
                  </div>
                  {shouldShowVoteResult(p.alias) ? (
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: '14px', color: '#6B7280' }}>Voted for:</div>
                      <div style={{ fontWeight: 'bold', fontSize: '18px', color: hasVoted === 'Wealth' ? '#EAB308' : '#10B981' }}>
                        {hasVoted}
                      </div>
                    </div>
                  ) : hasVoted ? (
                    <div style={{ textAlign: 'center', color: '#6B7280', fontSize: '14px' }}>
                      ✓ Vote Submitted (Hidden)
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {!isCurrentPlayer && (
                        <div style={{ 
                          padding: '8px', 
                          backgroundColor: '#FEF3C7', 
                          borderRadius: '4px', 
                          fontSize: '12px', 
                          textAlign: 'center',
                          color: '#92400E'
                        }}>
                          ⚠️ Login as {p.alias} to vote
                        </div>
                      )}
                      <Button
                        onClick={() => handleVote(p.alias, 'Knowledge')}
                        style={{ 
                          backgroundColor: isCurrentPlayer ? '#10B981' : '#9CA3AF',
                          cursor: isCurrentPlayer ? 'pointer' : 'not-allowed'
                        }}
                        disabled={!isCurrentPlayer}
                      >
                        Knowledge
                      </Button>
                      <Button
                        onClick={() => handleVote(p.alias, 'Wealth')}
                        style={{ 
                          backgroundColor: isCurrentPlayer ? '#EAB308' : '#9CA3AF',
                          cursor: isCurrentPlayer ? 'pointer' : 'not-allowed'
                        }}
                        disabled={!isCurrentPlayer}
                      >
                        Wealth
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </Card>
          );
        })}
      </div>

      {/* SUBMIT BUTTON */}
      {!gameMasterAuth && (
        <div style={{ textAlign: 'center', marginBottom: '24px' }}>
          <Button
            onClick={handleSubmitRound}
            disabled={Object.keys(getSafeVotes()).length === 0}
            style={{ 
              backgroundColor: Object.keys(getSafeVotes()).length === 0 ? '#9CA3AF' : '#DC2626',
              padding: '12px 32px', 
              fontSize: '18px' 
            }}
          >
            Submit Round ({Object.keys(getSafeVotes()).length}/{players.length} votes)
          </Button>
        </div>
      )}

      {/* VOTING HISTORY TABLE - Game Master Only */}
      {gameMasterAuth && getSafeVotingHistory().length > 0 && (
        <Card style={{ marginBottom: '24px' }}>
          <h3 style={{ fontSize: '20px', fontWeight: 'bold', marginBottom: '16px' }}>📋 Voting History</h3>
          <div style={{ overflowX: 'auto', marginBottom: '16px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '14px' }}>
              <thead>
                <tr style={{ backgroundColor: '#F3F4F6' }}>
                  <th style={{ padding: '8px', textAlign: 'left', borderBottom: '2px solid #E5E7EB', position: 'sticky', left: 0, backgroundColor: '#F3F4F6' }}>
                    Student Name
                  </th>
                  {getSafeVotingHistory().map((_, index) => (
                    <th key={index} style={{ padding: '8px', textAlign: 'center', borderBottom: '2px solid #E5E7EB', minWidth: '80px' }}>
                      Round {index + 1}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {players.map(player => (
                  <tr key={player.alias} style={{ borderBottom: '1px solid #E5E7EB' }}>
                    <td style={{ 
                      padding: '8px', 
                      fontWeight: '500', 
                      position: 'sticky', 
                      left: 0, 
                      backgroundColor: 'white',
                      borderRight: '1px solid #E5E7EB'
                    }}>
                      {player.real}
                      <div style={{ fontSize: '12px', color: '#6B7280' }}>({player.alias})</div>
                    </td>
                    {getSafeVotingHistory().map((roundData, roundIndex) => {
                      const choice = roundData.votes[player.alias];
                      return (
                        <td key={roundIndex} style={{ 
                          padding: '8px', 
                          textAlign: 'center',
                          backgroundColor: choice === 'Wealth' ? '#FEF3C7' : choice === 'Knowledge' ? '#D1FAE5' : '#FEE2E2',
                          color: choice === 'Wealth' ? '#92400E' : choice === 'Knowledge' ? '#065F46' : '#DC2626'
                        }}>
                          {choice || 'No Vote (-1)'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          
          {/* Round Summary */}
          <div style={{ padding: '12px', backgroundColor: '#F9FAFB', borderRadius: '6px' }}>
            <h4 style={{ marginBottom: '8px', fontSize: '16px', fontWeight: 'bold' }}>Round Summary</h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '8px' }}>
              {getSafeVotingHistory().map((roundData, index) => (
                <div key={index} style={{ 
                  padding: '8px', 
                  backgroundColor: 'white', 
                  borderRadius: '4px',
                  border: '1px solid #E5E7EB'
                }}>
                  <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>Round {roundData.round}</div>
                  <div style={{ fontSize: '12px', color: '#6B7280' }}>
                    💰 Wealth: {roundData.results.numW} ({(roundData.results.wealthPercentage * 100).toFixed(1)}%)
                  </div>
                  <div style={{ fontSize: '12px', color: '#6B7280' }}>
                    📚 Knowledge: {roundData.results.numK} ({(roundData.results.knowledgePercentage * 100).toFixed(1)}%)
                  </div>
                  {roundData.results.nonVoters > 0 && (
                    <div style={{ fontSize: '12px', color: '#DC2626', fontWeight: 'bold' }}>⚠️ Non-voters: {roundData.results.nonVoters}</div>
                  )}
                  {roundData.results.isPerfectCooperation && (
                    <div style={{ fontSize: '12px', color: '#059669', fontWeight: 'bold' }}>🎯 Perfect Cooperation</div>
                  )}
                  {roundData.results.isMinorityBonus && (
                    <div style={{ fontSize: '12px', color: '#F59E0B', fontWeight: 'bold' }}>💰 Minority Bonus</div>
                  )}
                  {roundData.results.wealthPercentage > 0.8 && (
                    <div style={{ fontSize: '12px', color: '#DC2626', fontWeight: 'bold' }}>⚠️ Greed Penalty</div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}

      {/* PLAYER SCORES */}
      <Card style={{ marginBottom: '24px' }}>
        <h3 style={{ fontSize: '20px', fontWeight: 'bold', marginBottom: '16px' }}>🏆 Player Scores</h3>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ backgroundColor: '#F3F4F6' }}>
                <th style={{ padding: '12px', textAlign: 'left', borderBottom: '2px solid #E5E7EB' }}>
                  {gameState.showReal ? 'Name' : 'Alias'}
                </th>
                <th style={{ padding: '12px', textAlign: 'center', borderBottom: '2px solid #E5E7EB' }}>Total Score</th>
                <th style={{ padding: '12px', textAlign: 'center', borderBottom: '2px solid #E5E7EB' }}>Rank</th>
                {gameState.results && (
                  <th style={{ padding: '12px', textAlign: 'center', borderBottom: '2px solid #E5E7EB' }}>Last Round</th>
                )}
              </tr>
            </thead>
            <tbody>
              {[...players]
                .sort((a, b) => b.total - a.total)
                .map((p, index) => (
                <tr key={p.alias} style={{ borderBottom: '1px solid #E5E7EB' }}>
                  <td style={{ padding: '12px', fontWeight: '500' }}>
                    {gameState.showReal ? p.real : p.alias}
                  </td>
                  <td style={{ padding: '12px', textAlign: 'center', fontWeight: 'bold', color: p.total >= 0 ? '#059669' : '#DC2626' }}>
                    {p.total.toFixed(2)}
                  </td>
                  <td style={{ padding: '12px', textAlign: 'center' }}>
                    {index + 1}
                    {index === 0 && ' 🥇'}
                    {index === 1 && ' 🥈'} 
                    {index === 2 && ' 🥉'}
                  </td>
                  {gameState.results && (
                    <td style={{ 
                      padding: '12px', 
                      textAlign: 'center', 
                      color: gameState.results.payoffs[p.alias] >= 0 ? '#059669' : '#DC2626',
                      fontWeight: 'bold'
                    }}>
                      {gameState.results.payoffs[p.alias] >= 0 ? '+' : ''}{gameState.results.payoffs[p.alias].toFixed(2)}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* ROUND RESULTS */}
      {gameState.results && (
        <Card style={{ backgroundColor: '#F3F4F6' }}>
          <h3 style={{ fontSize: '24px', fontWeight: 'bold', marginBottom: '16px' }}>📈 Round {gameState.round - 1} Results</h3>
          <div style={{ marginBottom: '16px' }}>
            {gameState.showVoteChart && <BarChart wealthVotes={gameState.results.numW} knowledgeVotes={gameState.results.numK} total={gameState.results.tot} />}
            <div style={{ marginBottom: '12px' }}>
              <p style={{ fontSize: '18px', marginBottom: '8px' }}>
                <strong>Wealth:</strong> {gameState.results.numW} players ({(gameState.results.wealthPercentage * 100).toFixed(1)}%) | 
                <strong> Knowledge:</strong> {gameState.results.numK} players ({(gameState.results.knowledgePercentage * 100).toFixed(1)}%)
              </p>
              {gameState.results.nonVoters > 0 && (
                <p style={{ fontSize: '16px', color: '#DC2626', fontWeight: 'bold' }}>
                  ⚠️ {gameState.results.nonVoters} players didn't vote and received -1 point penalty
                </p>
              )}
              <p style={{ fontSize: '16px', color: '#059669', fontWeight: 'bold' }}>
                Knowledge Bonus: +{gameState.results.knowledgePercentage.toFixed(2)} points for everyone who voted
              </p>
            </div>
            
            {/* Special case notifications */}
            {gameState.results.isPerfectCooperation && (
              <div style={{ 
                padding: '12px', 
                backgroundColor: '#D1FAE5', 
                borderRadius: '6px', 
                color: '#059669', 
                fontWeight: 'bold',
                marginBottom: '12px'
              }}>
                🎯 PERFECT COOPERATION! Everyone who voted chose Knowledge - All voters get 1.5 points!
              </div>
            )}
            
            {gameState.results.isMinorityBonus && (
              <div style={{ 
                padding: '12px', 
                backgroundColor: '#FEF3C7', 
                borderRadius: '6px', 
                color: '#F59E0B', 
                fontWeight: 'bold',
                marginBottom: '12px'
              }}>
                💰 MINORITY BONUS! {(gameState.results.knowledgePercentage * 100).toFixed(1)}% of voters chose Knowledge (≥90%) - Wealth choosers get 3 points!
              </div>
            )}
            
            {gameState.results.wealthPercentage > 0.8 && gameState.results.tot > 0 && (
              <div style={{ 
                padding: '12px', 
                backgroundColor: '#FEE2E2', 
                borderRadius: '6px', 
                color: '#DC2626', 
                fontWeight: 'bold',
                marginBottom: '12px'
              }}>
                ⚠️ GREED PENALTY! More than 80% of voters chose Wealth - All voters lose 2 additional points!
              </div>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
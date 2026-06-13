import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { Home, RotateCcw, Zap, Ghost, Shield, Snowflake } from "lucide-react";

type Ball = {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  stripe: boolean;
  type: "cue" | "solid" | "stripe" | "eight";
  pocketed: boolean;
  rotation: number;
};

type PowerUpType = "power_strike" | "ghost_ball" | "barrier" | "ice_zone";

type PowerUp = {
  id: string;
  type: PowerUpType;
  x: number;
  y: number;
  radius: number;
  collected: boolean;
};

type ActivePowerUp = {
  type: PowerUpType;
  active: boolean;
};

type Barrier = {
  x: number;
  y: number;
  width: number;
  height: number;
  hits: number;
  angle: number;
};

type IceZone = {
  x: number;
  y: number;
  radius: number;
};

type PocketState = {
  index: number;
  blocked: boolean;
  warningTime: number;
  blockedTime: number;
};

type Player = {
  nickname: string;
  avatarColor: string;
  ballType: "solid" | "stripe" | null;
  pocketedBalls: number[];
  timeRemaining: number; // in seconds
};

const TABLE_WIDTH = 800;
const TABLE_HEIGHT = 400;
const BALL_RADIUS = 10;
const POCKET_RADIUS = 18;
const FRICTION = 0.98;
const MIN_VELOCITY = 0.05;
const POWERUP_RADIUS = 12;
const PLAYER_TIME_LIMIT = 300; // 5 minutes in seconds

const POCKETS = [
  { x: 10, y: 10 },
  { x: TABLE_WIDTH / 2, y: 10 },
  { x: TABLE_WIDTH - 10, y: 10 },
  { x: 10, y: TABLE_HEIGHT - 10 },
  { x: TABLE_WIDTH / 2, y: TABLE_HEIGHT - 10 },
  { x: TABLE_WIDTH - 10, y: TABLE_HEIGHT - 10 },
];

export function GameChaos() {
  const navigate = useNavigate();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [balls, setBalls] = useState<Ball[]>([]);
  const [player1, setPlayer1] = useState<Player>({ 
    nickname: "Gracz 1", 
    avatarColor: "#3b82f6", 
    ballType: null, 
    pocketedBalls: [],
    timeRemaining: PLAYER_TIME_LIMIT
  });
  const [player2, setPlayer2] = useState<Player>({ 
    nickname: "Gracz 2", 
    avatarColor: "#ef4444", 
    ballType: null, 
    pocketedBalls: [],
    timeRemaining: PLAYER_TIME_LIMIT
  });
  const [currentPlayer, setCurrentPlayer] = useState<"player1" | "player2">("player1");
  const [opponentType, setOpponentType] = useState<"bot" | "local">("bot");
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragEnd, setDragEnd] = useState<{ x: number; y: number } | null>(null);
  const [gameState, setGameState] = useState<"playing" | "aiming" | "waiting" | "gameover" | "placing_barrier" | "placing_ice">("aiming");
  const [message, setMessage] = useState("Gracz 1 - Twoja kolej!");
  const [winner, setWinner] = useState("");
  const [turnPocketedCorrectBall, setTurnPocketedCorrectBall] = useState(false);
  const [turnPocketedAnyBall, setTurnPocketedAnyBall] = useState(false); // Nowa zmienna dla dowolnej bili
  const animationRef = useRef<number>();
  
  // Chaos mechanics
  const [powerUps, setPowerUps] = useState<PowerUp[]>([]);
  const [player1Inventory, setPlayer1Inventory] = useState<PowerUpType[]>([]);
  const [player2Inventory, setPlayer2Inventory] = useState<PowerUpType[]>([]);
  const [activePowerUp, setActivePowerUp] = useState<ActivePowerUp | null>(null);
  const [barriers, setBarriers] = useState<Barrier[]>([]);
  const [iceZones, setIceZones] = useState<IceZone[]>([]);
  const [pocketStates, setPocketStates] = useState<PocketState[]>(
    POCKETS.map((_, index) => ({ index, blocked: false, warningTime: 0, blockedTime: 0 }))
  );
  const [placingPosition, setPlacingPosition] = useState<{ x: number; y: number } | null>(null);
  const timerRef = useRef<NodeJS.Timeout>();

  useEffect(() => {
    const savedOpponentType = sessionStorage.getItem("chaosOpponentType") as "bot" | "local";
    if (savedOpponentType) {
      setOpponentType(savedOpponentType);
      if (savedOpponentType === "bot") {
        setPlayer2(prev => ({ ...prev, nickname: "Bot" }));
      }
    }

    initializeBalls();
    spawnPowerUps();
    startPocketDynamics();
  }, []);

  // Timer for current player
  useEffect(() => {
    if (gameState === "aiming" || gameState === "playing") {
      timerRef.current = setInterval(() => {
        if (currentPlayer === "player1") {
          setPlayer1(prev => {
            const newTime = prev.timeRemaining - 1;
            if (newTime <= 0) {
              endGame("player2", "Czas gracza 1 minął!");
              return { ...prev, timeRemaining: 0 };
            }
            return { ...prev, timeRemaining: newTime };
          });
        } else {
          setPlayer2(prev => {
            const newTime = prev.timeRemaining - 1;
            if (newTime <= 0) {
              endGame("player1", "Czas gracza 2 minął!");
              return { ...prev, timeRemaining: 0 };
            }
            return { ...prev, timeRemaining: newTime };
          });
        }
      }, 1000);
    }

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, [gameState, currentPlayer]);

  const initializeBalls = () => {
    const newBalls: Ball[] = [];
    
    newBalls.push({
      id: 0,
      x: TABLE_WIDTH * 0.25,
      y: TABLE_HEIGHT / 2,
      vx: 0,
      vy: 0,
      radius: BALL_RADIUS,
      color: "#ffffff",
      stripe: false,
      type: "cue",
      pocketed: false,
      rotation: 0,
    });

    const ballColors = [
      { id: 1, color: "#fbbf24", type: "solid" as const },
      { id: 2, color: "#3b82f6", type: "solid" as const },
      { id: 3, color: "#ef4444", type: "solid" as const },
      { id: 4, color: "#a855f7", type: "solid" as const },
      { id: 5, color: "#f97316", type: "solid" as const },
      { id: 6, color: "#22c55e", type: "solid" as const },
      { id: 7, color: "#991b1b", type: "solid" as const },
      { id: 8, color: "#000000", type: "eight" as const },
      { id: 9, color: "#fbbf24", type: "stripe" as const },
      { id: 10, color: "#3b82f6", type: "stripe" as const },
      { id: 11, color: "#ef4444", type: "stripe" as const },
      { id: 12, color: "#a855f7", type: "stripe" as const },
      { id: 13, color: "#f97316", type: "stripe" as const },
      { id: 14, color: "#22c55e", type: "stripe" as const },
      { id: 15, color: "#991b1b", type: "stripe" as const },
    ];

    const startX = TABLE_WIDTH * 0.7;
    const startY = TABLE_HEIGHT / 2;
    const spacing = BALL_RADIUS * 2.1;

    let ballIndex = 0;
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col <= row; col++) {
        if (ballIndex < ballColors.length) {
          const ball = ballColors[ballIndex];
          const x = startX + row * spacing * Math.cos(Math.PI / 6);
          const y = startY + (col - row / 2) * spacing;
          
          newBalls.push({
            ...ball,
            x,
            y,
            vx: 0,
            vy: 0,
            radius: BALL_RADIUS,
            stripe: ball.type === "stripe",
            pocketed: false,
            rotation: Math.random() * Math.PI * 2,
          });
          ballIndex++;
        }
      }
    }

    setBalls(newBalls);
  };

  const spawnPowerUps = () => {
    const types: PowerUpType[] = ["power_strike", "ghost_ball", "barrier", "ice_zone"];
    const newPowerUps: PowerUp[] = [];

    for (let i = 0; i < 4; i++) {
      const type = types[Math.floor(Math.random() * types.length)];
      const x = 50 + Math.random() * (TABLE_WIDTH - 100);
      const y = 50 + Math.random() * (TABLE_HEIGHT - 100);
      
      newPowerUps.push({
        id: `powerup-${i}-${Date.now()}`,
        type,
        x,
        y,
        radius: POWERUP_RADIUS,
        collected: false,
      });
    }

    setPowerUps(newPowerUps);
  };

  const startPocketDynamics = () => {
    setInterval(() => {
      setPocketStates(prev => {
        const newStates = [...prev];
        const blockedCount = newStates.filter(p => p.blocked).length;

        // Update warning and blocked times
        newStates.forEach(state => {
          if (state.warningTime > 0) {
            state.warningTime -= 1;
            if (state.warningTime === 0 && blockedCount < 3) {
              state.blocked = true;
              state.blockedTime = 20;
            }
          }
          if (state.blocked && state.blockedTime > 0) {
            state.blockedTime -= 1;
            if (state.blockedTime === 0) {
              state.blocked = false;
            }
          }
        });

        // Randomly trigger warning for unblocked pockets
        if (blockedCount < 3 && Math.random() < 0.05) {
          const availablePockets = newStates.filter(p => !p.blocked && p.warningTime === 0);
          if (availablePockets.length > 0) {
            const randomPocket = availablePockets[Math.floor(Math.random() * availablePockets.length)];
            randomPocket.warningTime = 3;
          }
        }

        return newStates;
      });
    }, 1000);
  };

  const endGame = (winnerPlayer: "player1" | "player2", reason: string) => {
    setGameState("gameover");
    const winnerName = winnerPlayer === "player1" ? player1.nickname : player2.nickname;
    setWinner(winnerName);
    setMessage(reason);
  };

  useEffect(() => {
    if (gameState === "playing") {
      animationRef.current = requestAnimationFrame(updatePhysics);
      return () => {
        if (animationRef.current) {
          cancelAnimationFrame(animationRef.current);
        }
      };
    }
  }, [gameState, balls, activePowerUp, barriers, iceZones]);

  const updatePhysics = () => {
    setBalls((prevBalls) => {
      const newBalls = [...prevBalls];
      let hasMovement = false;

      newBalls.forEach((ball) => {
        if (!ball.pocketed) {
          ball.x += ball.vx;
          ball.y += ball.vy;
          
          // Check if ball is in ice zone
          let inIceZone = false;
          iceZones.forEach(zone => {
            const dx = ball.x - zone.x;
            const dy = ball.y - zone.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < zone.radius) {
              inIceZone = true;
            }
          });
          
          // Apply friction (no friction in ice zone)
          if (!inIceZone) {
            ball.vx *= FRICTION;
            ball.vy *= FRICTION;
          }
          
          const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
          ball.rotation += speed * 0.5;

          // Wall collisions
          if (ball.x - ball.radius < 0 || ball.x + ball.radius > TABLE_WIDTH) {
            ball.vx *= -0.8;
            ball.x = Math.max(ball.radius, Math.min(TABLE_WIDTH - ball.radius, ball.x));
          }
          if (ball.y - ball.radius < 0 || ball.y + ball.radius > TABLE_HEIGHT) {
            ball.vy *= -0.8;
            ball.y = Math.max(ball.radius, Math.min(TABLE_HEIGHT - ball.radius, ball.y));
          }

          // Barrier collisions
          barriers.forEach((barrier, index) => {
            const cos = Math.cos(barrier.angle);
            const sin = Math.sin(barrier.angle);
            
            const localX = (ball.x - barrier.x) * cos + (ball.y - barrier.y) * sin;
            const localY = -(ball.x - barrier.x) * sin + (ball.y - barrier.y) * cos;
            
            if (Math.abs(localX) < barrier.width / 2 + ball.radius && 
                Math.abs(localY) < barrier.height / 2 + ball.radius) {
              
              if (Math.abs(localX) < barrier.width / 2) {
                ball.vy *= -0.8;
              } else {
                ball.vx *= -0.8;
              }
              
              setBarriers(prev => {
                const newBarriers = [...prev];
                newBarriers[index].hits -= 1;
                return newBarriers.filter(b => b.hits > 0);
              });
            }
          });

          if (Math.abs(ball.vx) < MIN_VELOCITY && Math.abs(ball.vy) < MIN_VELOCITY) {
            ball.vx = 0;
            ball.vy = 0;
          }

          if (ball.vx !== 0 || ball.vy !== 0) {
            hasMovement = true;
          }
        }
      });

      // Ball collisions
      for (let i = 0; i < newBalls.length; i++) {
        for (let j = i + 1; j < newBalls.length; j++) {
          const ball1 = newBalls[i];
          const ball2 = newBalls[j];
          
          if (!ball1.pocketed && !ball2.pocketed) {
            // Ghost ball logic: cue ball passes through opponent's balls
            if (activePowerUp?.type === "ghost_ball" && ball1.type === "cue") {
              const currentPlayerData = currentPlayer === "player1" ? player1 : player2;
              if (currentPlayerData.ballType && ball2.type !== currentPlayerData.ballType && ball2.type !== "eight") {
                continue; // Skip collision
              }
            }
            
            const dx = ball2.x - ball1.x;
            const dy = ball2.y - ball1.y;
            const distance = Math.sqrt(dx * dx + dy * dy);
            
            if (distance < ball1.radius + ball2.radius) {
              const angle = Math.atan2(dy, dx);
              const sin = Math.sin(angle);
              const cos = Math.cos(angle);

              const vx1 = ball1.vx * cos + ball1.vy * sin;
              const vy1 = ball1.vy * cos - ball1.vx * sin;
              const vx2 = ball2.vx * cos + ball2.vy * sin;
              const vy2 = ball2.vy * cos - ball2.vx * sin;

              const temp = vx1;
              ball1.vx = (vx2 * cos - vy1 * sin) * 0.95;
              ball1.vy = (vy1 * cos + vx2 * sin) * 0.95;
              ball2.vx = (temp * cos - vy2 * sin) * 0.95;
              ball2.vy = (vy2 * cos + temp * sin) * 0.95;

              const overlap = ball1.radius + ball2.radius - distance;
              ball1.x -= overlap / 2 * cos;
              ball1.y -= overlap / 2 * sin;
              ball2.x += overlap / 2 * cos;
              ball2.y += overlap / 2 * sin;
            }
          }
        }
      }

      // Check pockets (only unblocked ones)
      newBalls.forEach((ball) => {
        if (!ball.pocketed) {
          POCKETS.forEach((pocket, pocketIndex) => {
            const pocketState = pocketStates[pocketIndex];
            if (pocketState.blocked) return;
            
            const dx = ball.x - pocket.x;
            const dy = ball.y - pocket.y;
            const distance = Math.sqrt(dx * dx + dy * dy);
            
            if (distance < POCKET_RADIUS) {
              ball.pocketed = true;
              ball.vx = 0;
              ball.vy = 0;
              
              if (ball.type !== "cue") {
                const currentPlayerData = currentPlayer === "player1" ? player1 : player2;
                
                // Oznacz że gracz wbił dowolną bilę (dla dodatkowej tury)
                setTurnPocketedAnyBall(true);
                
                if (currentPlayer === "player1") {
                  setPlayer1(prev => ({ ...prev, pocketedBalls: [...prev.pocketedBalls, ball.id] }));
                  
                  if (!player1.ballType && ball.type !== "eight") {
                    setPlayer1(prev => ({ ...prev, ballType: ball.type as "solid" | "stripe" }));
                    setPlayer2(prev => ({ ...prev, ballType: ball.type === "solid" ? "stripe" : "solid" }));
                  }
                  
                  if (currentPlayerData?.ballType && ball.type === currentPlayerData.ballType) {
                    setTurnPocketedCorrectBall(true);
                  }
                } else {
                  setPlayer2(prev => ({ ...prev, pocketedBalls: [...prev.pocketedBalls, ball.id] }));
                  
                  if (!player2.ballType && ball.type !== "eight") {
                    setPlayer2(prev => ({ ...prev, ballType: ball.type as "solid" | "stripe" }));
                    setPlayer1(prev => ({ ...prev, ballType: ball.type === "solid" ? "stripe" : "solid" }));
                  }
                  
                  if (currentPlayerData?.ballType && ball.type === currentPlayerData.ballType) {
                    setTurnPocketedCorrectBall(true);
                  }
                }
              }
            }
          });
        }
      });

      // Check power-up collection
      const cueBall = newBalls.find(b => b.type === "cue" && !b.pocketed);
      if (cueBall) {
        powerUps.forEach(powerup => {
          if (!powerup.collected) {
            const dx = cueBall.x - powerup.x;
            const dy = cueBall.y - powerup.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist < BALL_RADIUS + POWERUP_RADIUS) {
              powerup.collected = true;
              
              if (currentPlayer === "player1" && player1Inventory.length < 3) {
                setPlayer1Inventory(prev => [...prev, powerup.type]);
              } else if (currentPlayer === "player2" && player2Inventory.length < 3) {
                setPlayer2Inventory(prev => [...prev, powerup.type]);
              }
              
              // Spawn new power-up
              setTimeout(() => {
                const types: PowerUpType[] = ["power_strike", "ghost_ball", "barrier", "ice_zone"];
                const type = types[Math.floor(Math.random() * types.length)];
                const x = 50 + Math.random() * (TABLE_WIDTH - 100);
                const y = 50 + Math.random() * (TABLE_HEIGHT - 100);
                
                setPowerUps(prev => [
                  ...prev.filter(p => p.id !== powerup.id),
                  {
                    id: `powerup-${Date.now()}`,
                    type,
                    x,
                    y,
                    radius: POWERUP_RADIUS,
                    collected: false,
                  }
                ]);
              }, 2000);
            }
          }
        });
      }

      if (!hasMovement && gameState === "playing") {
        setTimeout(() => {
          const cueBall = newBalls.find(b => b.type === "cue");
          const eightBall = newBalls.find(b => b.id === 8);
          
          // Deactivate power-ups after turn
          setActivePowerUp(null);
          
          if (cueBall?.pocketed) {
            setMessage("Bila biała wpadła do łuzy!");
            setTimeout(() => {
              cueBall.pocketed = false;
              cueBall.x = TABLE_WIDTH * 0.25;
              cueBall.y = TABLE_HEIGHT / 2;
              cueBall.vx = 0;
              cueBall.vy = 0;
              switchTurn();
            }, 1500);
          } else if (eightBall?.pocketed) {
            const currentPlayerData = currentPlayer === "player1" ? player1 : player2;
            const playerBalls = newBalls.filter(b => 
              b.type === currentPlayerData?.ballType && b.id !== 8
            );
            const allPlayerBallsPocketed = playerBalls.every(b => b.pocketed);
            
            if (allPlayerBallsPocketed) {
              const winnerName = currentPlayer === "player1" ? "player1" : "player2";
              endGame(winnerName as any, `${currentPlayerData.nickname} wygrywa! Wszystkie bile wbite!`);
            } else {
              const loserName = currentPlayer;
              const winnerName = currentPlayer === "player1" ? "player2" : "player1";
              endGame(winnerName as any, `${currentPlayerData.nickname} wbił czarną za wcześnie!`);
            }
          } else {
            switchTurn();
          }
        }, 100);
      }

      return newBalls;
    });

    if (gameState === "playing") {
      animationRef.current = requestAnimationFrame(updatePhysics);
    }
  };

  const switchTurn = () => {
    setGameState("waiting");
    
    // Sprawdź czy gracz wbił dowolną bilę w tej turze (dla dodatkowej tury)
    if (turnPocketedAnyBall) {
      setTurnPocketedCorrectBall(false);
      setTurnPocketedAnyBall(false);
      
      const currentPlayerName = currentPlayer === "player1" ? player1.nickname : player2.nickname;
      setMessage(`${currentPlayerName} wbił bilę! Strzela ponownie!`);
      
      setTimeout(() => {
        if (currentPlayer === "player1") {
          setMessage("Gracz 1 - Twoja kolej!");
        } else if (opponentType === "local") {
          setMessage("Gracz 2 - Twoja kolej!");
        } else {
          setMessage("Ruch bota...");
        }
        
        setGameState("aiming");
        
        if (currentPlayer === "player2" && opponentType === "bot") {
          setTimeout(() => executeBotMove(), 1000);
        }
      }, 1500);
    } else {
      setTurnPocketedCorrectBall(false);
      setTurnPocketedAnyBall(false);
      
      if (currentPlayer === "player1") {
        setCurrentPlayer("player2");
        if (opponentType === "local") {
          setMessage("Gracz 2 - Twoja kolej!");
        } else {
          setMessage("Ruch bota...");
        }
        
        setTimeout(() => {
          setGameState("aiming");
          if (opponentType === "bot") {
            executeBotMove();
          }
        }, 1000);
      } else {
        setCurrentPlayer("player1");
        setMessage("Gracz 1 - Twoja kolej!");
        setGameState("aiming");
      }
    }
  };

  const executeBotMove = () => {
    const cueBall = balls.find(b => b.type === "cue" && !b.pocketed);
    if (!cueBall) return;

    let targetBalls = balls.filter(b => b.type !== "cue" && !b.pocketed && b.type !== "eight");

    if (player2.ballType) {
      targetBalls = targetBalls.filter(b => b.type === player2.ballType);

      if (targetBalls.length === 0) {
        const eightBall = balls.find(b => b.id === 8 && !b.pocketed);
        if (eightBall) {
          targetBalls = [eightBall];
        }
      }
    }

    if (targetBalls.length === 0) return;

    // Funkcja sprawdzająca kolizję z bilą lub barierą
    const checkCollision = (x: number, y: number, ignoreBallId?: number) => {
      // Sprawdź bile
      for (const ball of balls) {
        if (ball.pocketed || ball.id === cueBall.id || (ignoreBallId && ball.id === ignoreBallId)) continue;

        const dist = Math.sqrt(
          Math.pow(x - ball.x, 2) + Math.pow(y - ball.y, 2)
        );

        if (dist < BALL_RADIUS * 2.1) {
          return true;
        }
      }

      // Sprawdź bariery
      for (const barrier of barriers) {
        const cos = Math.cos(barrier.angle);
        const sin = Math.sin(barrier.angle);

        const localX = (x - barrier.x) * cos + (y - barrier.y) * sin;
        const localY = -(x - barrier.x) * sin + (y - barrier.y) * cos;

        if (Math.abs(localX) < barrier.width / 2 + BALL_RADIUS &&
            Math.abs(localY) < barrier.height / 2 + BALL_RADIUS) {
          return true;
        }
      }

      return false;
    };

    // Symulacja lotu bili
    const simulateBallPath = (startX: number, startY: number, vx: number, vy: number, maxSteps: number = 100) => {
      let x = startX;
      let y = startY;
      let velX = vx;
      let velY = vy;
      const path: { x: number; y: number }[] = [{ x, y }];

      for (let step = 0; step < maxSteps; step++) {
        x += velX;
        y += velY;

        // Sprawdź strefy lodowe - brak tarcia
        let inIceZone = false;
        for (const zone of iceZones) {
          const dx = x - zone.x;
          const dy = y - zone.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < zone.radius) {
            inIceZone = true;
            break;
          }
        }

        if (!inIceZone) {
          velX *= FRICTION;
          velY *= FRICTION;
        }

        // Odbicia od band
        if (x - BALL_RADIUS < 0 || x + BALL_RADIUS > TABLE_WIDTH) {
          velX *= -0.8;
          x = Math.max(BALL_RADIUS, Math.min(TABLE_WIDTH - BALL_RADIUS, x));
        }
        if (y - BALL_RADIUS < 0 || y + BALL_RADIUS > TABLE_HEIGHT) {
          velY *= -0.8;
          y = Math.max(BALL_RADIUS, Math.min(TABLE_HEIGHT - BALL_RADIUS, y));
        }

        path.push({ x, y });

        if (Math.abs(velX) < MIN_VELOCITY && Math.abs(velY) < MIN_VELOCITY) {
          break;
        }
      }

      return path;
    };

    // Sprawdź czy ścieżka jest wolna
    const isPathClear = (x1: number, y1: number, x2: number, y2: number, ignoreBallId?: number) => {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const steps = Math.max(Math.ceil(dist / 3), 10);

      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const checkX = x1 + dx * t;
        const checkY = y1 + dy * t;

        if (checkCollision(checkX, checkY, ignoreBallId)) {
          return false;
        }
      }
      return true;
    };

    // Oblicz punkt kontaktu
    const calculateContactPoint = (ballX: number, ballY: number, pocketX: number, pocketY: number) => {
      const dx = pocketX - ballX;
      const dy = pocketY - ballY;
      const dist = Math.sqrt(dx * dx + dy * dy);

      const contactX = ballX - (dx / dist) * BALL_RADIUS * 2;
      const contactY = ballY - (dy / dist) * BALL_RADIUS * 2;

      return { contactX, contactY };
    };

    // Analiza wszystkich możliwych strzałów
    const allShots: Array<{
      target: Ball;
      pocket: typeof POCKETS[0];
      pocketIndex: number;
      aimX: number;
      aimY: number;
      score: number;
      power: number;
      cutAngle: number;
      pocketingProbability: number;
    }> = [];

    for (const target of targetBalls) {
      POCKETS.forEach((pocket, pocketIndex) => {
        // Pomiń zablokowane łuzy
        if (pocketStates[pocketIndex].blocked) return;

        // Oblicz punkt kontaktu
        const { contactX, contactY } = calculateContactPoint(target.x, target.y, pocket.x, pocket.y);

        const cueToBallDx = contactX - cueBall.x;
        const cueToBallDy = contactY - cueBall.y;
        const cueToBallDist = Math.sqrt(cueToBallDx * cueToBallDx + cueToBallDy * cueToBallDy);

        // Sprawdź czy ścieżka jest wolna
        if (!isPathClear(cueBall.x, cueBall.y, target.x, target.y, target.id)) {
          return;
        }

        // Oblicz kąt cięcia
        const cueToTargetAngle = Math.atan2(target.y - cueBall.y, target.x - cueBall.x);
        const targetToPocketAngle = Math.atan2(pocket.y - target.y, pocket.x - target.x);
        let cutAngle = Math.abs(cueToTargetAngle - targetToPocketAngle) * (180 / Math.PI);
        if (cutAngle > 180) cutAngle = 360 - cutAngle;
        if (cutAngle > 90) cutAngle = 180 - cutAngle;

        // Odrzuć zbyt trudne strzały
        if (cutAngle > 75) return;

        const ballToPocketDist = Math.sqrt(
          Math.pow(pocket.x - target.x, 2) + Math.pow(pocket.y - target.y, 2)
        );

        if (!isPathClear(target.x, target.y, pocket.x, pocket.y, target.id)) {
          return;
        }

        // Symuluj lot bili
        const targetToPocketDx = pocket.x - target.x;
        const targetToPocketDy = pocket.y - target.y;
        const targetToPocketDist = Math.sqrt(targetToPocketDx * targetToPocketDx + targetToPocketDy * targetToPocketDy);

        const transferEfficiency = Math.cos(cutAngle * Math.PI / 180);
        const targetSpeed = 8 * transferEfficiency;
        const targetVx = (targetToPocketDx / targetToPocketDist) * targetSpeed;
        const targetVy = (targetToPocketDy / targetToPocketDist) * targetSpeed;

        const ballPath = simulateBallPath(target.x, target.y, targetVx, targetVy, 60);

        // Sprawdź czy trafi do łuzy
        let willPocket = false;
        let closestDistToPocket = Infinity;

        for (const point of ballPath) {
          const distToPocket = Math.sqrt(
            Math.pow(point.x - pocket.x, 2) + Math.pow(point.y - pocket.y, 2)
          );

          if (distToPocket < closestDistToPocket) {
            closestDistToPocket = distToPocket;
          }

          if (distToPocket < POCKET_RADIUS * 0.9) {
            willPocket = true;
            break;
          }
        }

        if (!willPocket && closestDistToPocket > POCKET_RADIUS * 1.5) {
          return;
        }

        // Oblicz prawdopodobieństwo wbicia
        let pocketingProbability = 1.0;

        const cutAngleFactor = 1 - (cutAngle / 75);
        pocketingProbability *= cutAngleFactor;

        const distanceFactor = 1 / (1 + ballToPocketDist / 300);
        pocketingProbability *= distanceFactor;

        const cueDistanceFactor = 1 / (1 + cueToBallDist / 250);
        pocketingProbability *= cueDistanceFactor;

        if (cutAngle < 15) pocketingProbability *= 1.3;
        if (cutAngle < 5) pocketingProbability *= 1.5;

        const score = pocketingProbability * 1000;

        // Optymalna moc
        let power;
        if (cueToBallDist < 100) {
          power = 6 + (1 - cutAngle / 75) * 3;
        } else if (cueToBallDist < 250) {
          power = 8 + (1 - cutAngle / 75) * 4;
        } else {
          power = 10 + (1 - cutAngle / 75) * 5;
        }

        if (cutAngle > 45) {
          power *= 1.15;
        }

        allShots.push({
          target,
          pocket,
          pocketIndex,
          aimX: contactX,
          aimY: contactY,
          score,
          power,
          cutAngle,
          pocketingProbability
        });
      });
    }

    // Sortuj od najlepszego
    allShots.sort((a, b) => b.score - a.score);

    // Wybór strzału
    let selectedShot;
    if (allShots.length > 0) {
      const topShots = allShots.slice(0, Math.min(5, allShots.length));

      const rand = Math.random();
      if (rand < 0.7 || topShots.length === 1) {
        selectedShot = topShots[0];
      } else if (rand < 0.9 && topShots.length >= 3) {
        selectedShot = topShots[Math.floor(Math.random() * 3)];
      } else {
        selectedShot = topShots[Math.floor(Math.random() * topShots.length)];
      }
    }

    if (selectedShot) {
      const dx = selectedShot.aimX - cueBall.x;
      const dy = selectedShot.aimY - cueBall.y;
      const distance = Math.sqrt(dx * dx + dy * dy);

      const baseAccuracy = 0.96 + Math.random() * 0.08;
      const skillBonus = selectedShot.pocketingProbability * 0.03;
      const accuracy = baseAccuracy + skillBonus;

      const finalPower = selectedShot.power * accuracy;

      cueBall.vx = (dx / distance) * finalPower;
      cueBall.vy = (dy / distance) * finalPower;
    } else {
      // Awaryjny strzał
      const target = targetBalls[0];
      const dx = target.x - cueBall.x;
      const dy = target.y - cueBall.y;
      const distance = Math.sqrt(dx * dx + dy * dy);

      const power = 9;
      cueBall.vx = (dx / distance) * power;
      cueBall.vy = (dy / distance) * power;
    }

    setGameState("playing");
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (currentPlayer === "player2" && opponentType === "bot") return;
    if (gameState === "placing_barrier" || gameState === "placing_ice") {
      return;
    }
    if (gameState !== "aiming") return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const cueBall = balls.find(b => b.type === "cue" && !b.pocketed);
    if (!cueBall) return;

    const dx = x - cueBall.x;
    const dy = y - cueBall.y;
    const distance = Math.sqrt(dx * dx + dy * dy);

    if (distance < BALL_RADIUS * 2) {
      setIsDragging(true);
      setDragStart({ x, y });
      setDragEnd({ x, y });
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (gameState === "placing_barrier" || gameState === "placing_ice") {
      setPlacingPosition({ x, y });
      return;
    }

    if (!isDragging) return;
    setDragEnd({ x, y });
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (gameState === "placing_barrier") {
      if (placingPosition) {
        setBarriers(prev => [...prev, {
          x: placingPosition.x,
          y: placingPosition.y,
          width: 60,
          height: 10,
          hits: 2,
          angle: 0
        }]);
      }
      setGameState("aiming");
      setPlacingPosition(null);
      return;
    }

    if (gameState === "placing_ice") {
      if (placingPosition) {
        setIceZones(prev => [...prev, {
          x: placingPosition.x,
          y: placingPosition.y,
          radius: 50
        }]);
      }
      setGameState("aiming");
      setPlacingPosition(null);
      return;
    }

    if (!isDragging || !dragStart || !dragEnd) return;

    const cueBall = balls.find(b => b.type === "cue" && !b.pocketed);
    if (!cueBall) return;

    const dx = dragStart.x - dragEnd.x;
    const dy = dragStart.y - dragEnd.y;
    let power = Math.min(Math.sqrt(dx * dx + dy * dy) / 10, 25);

    // Apply power strike
    if (activePowerUp?.type === "power_strike") {
      power *= 2.5;
    }

    if (power > 0.5) {
      const angle = Math.atan2(dy, dx);
      cueBall.vx = Math.cos(angle) * power;
      cueBall.vy = Math.sin(angle) * power;

      setGameState("playing");
      setMessage("Bile w ruchu...");
    }

    setIsDragging(false);
    setDragStart(null);
    setDragEnd(null);
  };

  const usePowerUp = (index: number) => {
    const inventory = currentPlayer === "player1" ? player1Inventory : player2Inventory;
    const powerUpType = inventory[index];
    
    if (!powerUpType) return;

    if (powerUpType === "barrier") {
      setGameState("placing_barrier");
      setMessage("Kliknij gdzie chcesz postawić barierę");
    } else if (powerUpType === "ice_zone") {
      setGameState("placing_ice");
      setMessage("Kliknij gdzie chcesz stworzyć lodową strefę");
    } else {
      setActivePowerUp({ type: powerUpType, active: true });
    }

    // Remove from inventory
    if (currentPlayer === "player1") {
      setPlayer1Inventory(prev => prev.filter((_, i) => i !== index));
    } else {
      setPlayer2Inventory(prev => prev.filter((_, i) => i !== index));
    }
  };

  useEffect(() => {
    const handleGlobalMouseMove = (e: MouseEvent) => {
      if (!isDragging && gameState !== "placing_barrier" && gameState !== "placing_ice") return;
      if (!canvasRef.current) return;

      const rect = canvasRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      if (gameState === "placing_barrier" || gameState === "placing_ice") {
        setPlacingPosition({ x, y });
      } else {
        setDragEnd({ x, y });
      }
    };

    const handleGlobalMouseUp = () => {
      if (isDragging) {
        handleMouseUp({} as any);
      }
    };

    if (isDragging || gameState === "placing_barrier" || gameState === "placing_ice") {
      window.addEventListener("mousemove", handleGlobalMouseMove);
      window.addEventListener("mouseup", handleGlobalMouseUp);
    }

    return () => {
      window.removeEventListener("mousemove", handleGlobalMouseMove);
      window.removeEventListener("mouseup", handleGlobalMouseUp);
    };
  }, [isDragging, dragStart, dragEnd, balls, gameState, placingPosition]);

  // Rendering
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, TABLE_WIDTH, TABLE_HEIGHT);

    // Draw table
    const tableGradient = ctx.createRadialGradient(
      TABLE_WIDTH / 2, TABLE_HEIGHT / 2, 0,
      TABLE_WIDTH / 2, TABLE_HEIGHT / 2, TABLE_HEIGHT
    );
    tableGradient.addColorStop(0, "#047857");
    tableGradient.addColorStop(1, "#065f46");
    ctx.fillStyle = tableGradient;
    ctx.fillRect(0, 0, TABLE_WIDTH, TABLE_HEIGHT);

    // Draw ice zones
    iceZones.forEach(zone => {
      const iceGradient = ctx.createRadialGradient(
        zone.x, zone.y, 0,
        zone.x, zone.y, zone.radius
      );
      iceGradient.addColorStop(0, "rgba(147, 197, 253, 0.4)");
      iceGradient.addColorStop(1, "rgba(147, 197, 253, 0)");
      ctx.fillStyle = iceGradient;
      ctx.beginPath();
      ctx.arc(zone.x, zone.y, zone.radius, 0, Math.PI * 2);
      ctx.fill();
      
      // Ice particles effect
      ctx.strokeStyle = "rgba(255, 255, 255, 0.6)";
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2 + Date.now() / 1000;
        const r = zone.radius * 0.7;
        ctx.beginPath();
        ctx.moveTo(zone.x + Math.cos(angle) * r * 0.8, zone.y + Math.sin(angle) * r * 0.8);
        ctx.lineTo(zone.x + Math.cos(angle) * r, zone.y + Math.sin(angle) * r);
        ctx.stroke();
      }
    });

    // Draw barriers
    barriers.forEach(barrier => {
      ctx.save();
      ctx.translate(barrier.x, barrier.y);
      ctx.rotate(barrier.angle);
      
      const barrierGradient = ctx.createLinearGradient(0, -barrier.height/2, 0, barrier.height/2);
      barrierGradient.addColorStop(0, "#dc2626");
      barrierGradient.addColorStop(0.5, "#ef4444");
      barrierGradient.addColorStop(1, "#dc2626");
      
      ctx.fillStyle = barrierGradient;
      ctx.fillRect(-barrier.width/2, -barrier.height/2, barrier.width, barrier.height);
      
      ctx.strokeStyle = "#7f1d1d";
      ctx.lineWidth = 2;
      ctx.strokeRect(-barrier.width/2, -barrier.height/2, barrier.width, barrier.height);
      
      // Hits indicator
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 10px Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`${barrier.hits}`, 0, 0);
      
      ctx.restore();
    });

    // Draw pockets
    POCKETS.forEach((pocket, index) => {
      const state = pocketStates[index];
      
      if (state.blocked) {
        // Blocked pocket
        ctx.fillStyle = "#374151";
        ctx.beginPath();
        ctx.arc(pocket.x, pocket.y, POCKET_RADIUS, 0, Math.PI * 2);
        ctx.fill();
        
        // X mark
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(pocket.x - 8, pocket.y - 8);
        ctx.lineTo(pocket.x + 8, pocket.y + 8);
        ctx.moveTo(pocket.x + 8, pocket.y - 8);
        ctx.lineTo(pocket.x - 8, pocket.y + 8);
        ctx.stroke();
      } else {
        // Normal pocket
        const pocketGradient = ctx.createRadialGradient(
          pocket.x, pocket.y, 0,
          pocket.x, pocket.y, POCKET_RADIUS
        );
        pocketGradient.addColorStop(0, "#000000");
        pocketGradient.addColorStop(0.7, "#1f2937");
        pocketGradient.addColorStop(1, "#374151");
        ctx.fillStyle = pocketGradient;
        ctx.beginPath();
        ctx.arc(pocket.x, pocket.y, POCKET_RADIUS, 0, Math.PI * 2);
        ctx.fill();
        
        ctx.strokeStyle = "#6b7280";
        ctx.lineWidth = 2;
        ctx.stroke();
        
        // Warning indicator
        if (state.warningTime > 0) {
          const warningY = pocket.y - POCKET_RADIUS - 15;
          const pulse = Math.sin(Date.now() / 200) * 3;
          
          ctx.fillStyle = "#fbbf24";
          ctx.font = "bold 20px Arial";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("!", pocket.x, warningY + pulse);
          
          // Warning circle
          ctx.strokeStyle = "#fbbf24";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(pocket.x, warningY, 12, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    });

    // Draw power-ups
    powerUps.forEach(powerup => {
      if (powerup.collected) return;
      
      const pulse = Math.sin(Date.now() / 300) * 2;
      const currentRadius = powerup.radius + pulse;
      
      let color = "#ffffff";
      let icon = "⚡";
      
      switch (powerup.type) {
        case "power_strike":
          color = "#fbbf24";
          icon = "⚡";
          break;
        case "ghost_ball":
          color = "#22c55e";
          icon = "👻";
          break;
        case "barrier":
          color = "#ef4444";
          icon = "🛡️";
          break;
        case "ice_zone":
          color = "#3b82f6";
          icon = "❄️";
          break;
      }
      
      const gradient = ctx.createRadialGradient(
        powerup.x, powerup.y, 0,
        powerup.x, powerup.y, currentRadius
      );
      gradient.addColorStop(0, color);
      gradient.addColorStop(1, color + "00");
      
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(powerup.x, powerup.y, currentRadius * 1.5, 0, Math.PI * 2);
      ctx.fill();
      
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(powerup.x, powerup.y, currentRadius, 0, Math.PI * 2);
      ctx.fill();
      
      ctx.font = "16px Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(icon, powerup.x, powerup.y);
    });

    // Draw placing preview
    if (placingPosition) {
      if (gameState === "placing_barrier") {
        ctx.save();
        ctx.translate(placingPosition.x, placingPosition.y);
        ctx.fillStyle = "rgba(220, 38, 38, 0.5)";
        ctx.fillRect(-30, -5, 60, 10);
        ctx.strokeStyle = "#dc2626";
        ctx.lineWidth = 2;
        ctx.strokeRect(-30, -5, 60, 10);
        ctx.restore();
      } else if (gameState === "placing_ice") {
        ctx.fillStyle = "rgba(147, 197, 253, 0.3)";
        ctx.beginPath();
        ctx.arc(placingPosition.x, placingPosition.y, 50, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#3b82f6";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    // Draw trajectory
    if (isDragging && dragStart && dragEnd && (currentPlayer === "player1" || opponentType === "local")) {
      const cueBall = balls.find(b => b.type === "cue" && !b.pocketed);
      if (cueBall) {
        const dx = dragStart.x - dragEnd.x;
        const dy = dragStart.y - dragEnd.y;
        let power = Math.min(Math.sqrt(dx * dx + dy * dy) / 10, 25);
        
        if (activePowerUp?.type === "power_strike") {
          power *= 2.5;
        }
        
        if (power > 0.5) {
          const angle = Math.atan2(dy, dx);
          const vx = Math.cos(angle) * power;
          const vy = Math.sin(angle) * power;
          
          let simX = cueBall.x;
          let simY = cueBall.y;
          let simVx = vx;
          let simVy = vy;
          
          ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
          ctx.lineWidth = 4;
          ctx.setLineDash([15, 10]);
          ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
          ctx.shadowBlur = 4;
          ctx.beginPath();
          ctx.moveTo(simX, simY);
          
          for (let step = 0; step < 25; step++) {
            simX += simVx;
            simY += simVy;
            simVx *= FRICTION;
            simVy *= FRICTION;
            
            if (simX - BALL_RADIUS < 0 || simX + BALL_RADIUS > TABLE_WIDTH) {
              simVx *= -0.8;
              simX = Math.max(BALL_RADIUS, Math.min(TABLE_WIDTH - BALL_RADIUS, simX));
            }
            if (simY - BALL_RADIUS < 0 || simY + BALL_RADIUS > TABLE_HEIGHT) {
              simVy *= -0.8;
              simY = Math.max(BALL_RADIUS, Math.min(TABLE_HEIGHT - BALL_RADIUS, simY));
            }
            
            ctx.lineTo(simX, simY);
            
            if (Math.abs(simVx) < 0.1 && Math.abs(simVy) < 0.1) {
              break;
            }
          }
          
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.shadowColor = "transparent";
          ctx.shadowBlur = 0;
          
          // Cue stick
          const cueLength = 80 + power * 4;
          const cueX = cueBall.x - Math.cos(angle) * cueLength;
          const cueY = cueBall.y - Math.sin(angle) * cueLength;
          
          const cueGradient = ctx.createLinearGradient(
            cueBall.x, cueBall.y, cueX, cueY
          );
          cueGradient.addColorStop(0, "#f59e0b");
          cueGradient.addColorStop(0.3, "#d97706");
          cueGradient.addColorStop(0.7, "#92400e");
          cueGradient.addColorStop(1, "#451a03");
          
          ctx.strokeStyle = cueGradient;
          ctx.lineWidth = 7;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(cueBall.x - Math.cos(angle) * (BALL_RADIUS + 5), 
                     cueBall.y - Math.sin(angle) * (BALL_RADIUS + 5));
          ctx.lineTo(cueX, cueY);
          ctx.stroke();
        }
      }
    }

    // Draw balls (shadows first)
    balls.forEach((ball) => {
      if (!ball.pocketed) {
        ctx.save();
        ctx.translate(ball.x + 3, ball.y + 3);
        ctx.beginPath();
        ctx.arc(0, 0, ball.radius, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
        ctx.shadowColor = "rgba(0, 0, 0, 0.4)";
        ctx.shadowBlur = 6;
        ctx.fill();
        ctx.restore();
      }
    });

    // Draw balls
    balls.forEach((ball) => {
      if (!ball.pocketed) {
        ctx.save();
        ctx.translate(ball.x, ball.y);
        ctx.rotate(ball.rotation);

        ctx.beginPath();
        ctx.arc(0, 0, ball.radius, 0, Math.PI * 2);
        ctx.clip();

        if (ball.type === "cue") {
          ctx.fillStyle = "#f3f4f6";
          ctx.fillRect(-ball.radius, -ball.radius, ball.radius * 2, ball.radius * 2);
        } else if (ball.stripe) {
          ctx.fillStyle = "#f3f4f6";
          ctx.fillRect(-ball.radius, -ball.radius, ball.radius * 2, ball.radius * 2);
          
          const stripeWidth = ball.radius * 1.0;
          ctx.fillStyle = ball.color;
          ctx.fillRect(-ball.radius, -stripeWidth / 2, ball.radius * 2, stripeWidth);
        } else {
          ctx.fillStyle = ball.color;
          ctx.fillRect(-ball.radius, -ball.radius, ball.radius * 2, ball.radius * 2);
        }

        if (ball.id !== 0) {
          ctx.save();
          ctx.rotate(-ball.rotation);
          
          ctx.beginPath();
          ctx.arc(0, 0, ball.radius * 0.55, 0, Math.PI * 2);
          ctx.fillStyle = "#ffffff";
          ctx.fill();
          
          ctx.fillStyle = ball.id === 8 ? "#000000" : ball.color;
          ctx.font = `bold ${ball.radius * 0.85}px Arial`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(ball.id.toString(), 0, ball.radius * 0.05);
          ctx.restore();
        }

        ctx.rotate(-ball.rotation);

        const innerShadow = ctx.createRadialGradient(
          -ball.radius * 0.2, -ball.radius * 0.2, ball.radius * 0.5,
          0, 0, ball.radius
        );
        innerShadow.addColorStop(0, "rgba(0, 0, 0, 0)");
        innerShadow.addColorStop(0.8, "rgba(0, 0, 0, 0.15)");
        innerShadow.addColorStop(1, "rgba(0, 0, 0, 0.6)");
        
        ctx.fillStyle = innerShadow;
        ctx.beginPath();
        ctx.arc(0, 0, ball.radius, 0, Math.PI * 2);
        ctx.fill();

        const specularHighlight = ctx.createRadialGradient(
          -ball.radius * 0.4, -ball.radius * 0.4, 0,
          -ball.radius * 0.4, -ball.radius * 0.4, ball.radius * 0.6
        );
        specularHighlight.addColorStop(0, "rgba(255, 255, 255, 0.85)");
        specularHighlight.addColorStop(0.3, "rgba(255, 255, 255, 0.3)");
        specularHighlight.addColorStop(1, "rgba(255, 255, 255, 0)");
        
        ctx.fillStyle = specularHighlight;
        ctx.beginPath();
        ctx.arc(0, 0, ball.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }
    });
  }, [balls, isDragging, dragStart, dragEnd, currentPlayer, powerUps, pocketStates, barriers, iceZones, placingPosition, gameState, activePowerUp]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const getPowerUpIcon = (type: PowerUpType) => {
    switch (type) {
      case "power_strike":
        return <Zap className="size-5" />;
      case "ghost_ball":
        return <Ghost className="size-5" />;
      case "barrier":
        return <Shield className="size-5" />;
      case "ice_zone":
        return <Snowflake className="size-5" />;
    }
  };

  const getPowerUpColor = (type: PowerUpType) => {
    switch (type) {
      case "power_strike":
        return "bg-yellow-500";
      case "ghost_ball":
        return "bg-green-500";
      case "barrier":
        return "bg-red-500";
      case "ice_zone":
        return "bg-blue-500";
    }
  };

  const handleRestart = () => {
    initializeBalls();
    setCurrentPlayer("player1");
    setGameState("aiming");
    setMessage("Gracz 1 - Twoja kolej!");
    setWinner("");
    setPlayer1({ ...player1, ballType: null, pocketedBalls: [], timeRemaining: PLAYER_TIME_LIMIT });
    setPlayer2({ ...player2, ballType: null, pocketedBalls: [], timeRemaining: PLAYER_TIME_LIMIT });
    setPlayer1Inventory([]);
    setPlayer2Inventory([]);
    setBarriers([]);
    setIceZones([]);
    setActivePowerUp(null);
    spawnPowerUps();
  };

  const currentInventory = currentPlayer === "player1" ? player1Inventory : player2Inventory;

  return (
    <div className="size-full flex flex-col bg-gradient-to-br from-slate-900 via-red-900 to-slate-900">
      {/* Header */}
      <div className="bg-slate-950 shadow-lg p-4 border-b-4 border-red-500">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <button
            onClick={() => navigate("/")}
            className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg transition-colors"
          >
            <Home className="size-5" />
            <span>Menu</span>
          </button>
          
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 text-yellow-400">
              <Zap className="size-6" />
              <h1 className="text-2xl font-bold text-white">TRYB CHAOS</h1>
            </div>
          </div>
          
          <button
            onClick={handleRestart}
            className="flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded-lg transition-colors"
          >
            <RotateCcw className="size-5" />
            <span>Restart</span>
          </button>
        </div>
      </div>

      {/* Game Area */}
      <div className="flex-1 flex items-center justify-center p-4">
        <div className="relative">
          {/* Timers */}
          <div className="flex items-center justify-between gap-8 mb-4">
            <div className={`px-6 py-3 rounded-xl font-bold text-2xl ${
              currentPlayer === "player1" ? "bg-blue-600 ring-4 ring-blue-400" : "bg-slate-700"
            }`}>
              <span className="text-white">{player1.nickname}: </span>
              <span className={player1.timeRemaining < 60 ? "text-red-400 animate-pulse" : "text-yellow-400"}>
                {formatTime(player1.timeRemaining)}
              </span>
              {/* Wbite bile gracza 1 */}
              {player1.pocketedBalls.length > 0 && (
                <div className="flex gap-1 mt-2">
                  {player1.pocketedBalls.map((ballId) => {
                    const ball = balls.find(b => b.id === ballId);
                    if (!ball) return null;
                    return (
                      <div
                        key={ballId}
                        className="relative w-5 h-5 rounded-full border border-white/50 flex items-center justify-center text-[8px] font-bold"
                        style={{ backgroundColor: ball.color, color: ball.id === 8 ? "#000" : "#fff" }}
                        title={`Bila ${ballId}`}
                      >
                        {ball.stripe && (
                          <div className="absolute inset-0 flex items-center justify-center">
                            <div className="w-full h-2 bg-white/90" />
                          </div>
                        )}
                        <span className="relative z-10 drop-shadow-sm">{ballId}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="px-6 py-3 bg-yellow-600 rounded-xl">
              <span className="text-white font-bold text-lg">{message}</span>
            </div>

            <div className={`px-6 py-3 rounded-xl font-bold text-2xl ${
              currentPlayer === "player2" ? "bg-red-600 ring-4 ring-red-400" : "bg-slate-700"
            }`}>
              <span className="text-white">{player2.nickname}: </span>
              <span className={player2.timeRemaining < 60 ? "text-red-400 animate-pulse" : "text-yellow-400"}>
                {formatTime(player2.timeRemaining)}
              </span>
              {/* Wbite bile gracza 2 */}
              {player2.pocketedBalls.length > 0 && (
                <div className="flex gap-1 mt-2">
                  {player2.pocketedBalls.map((ballId) => {
                    const ball = balls.find(b => b.id === ballId);
                    if (!ball) return null;
                    return (
                      <div
                        key={ballId}
                        className="relative w-5 h-5 rounded-full border border-white/50 flex items-center justify-center text-[8px] font-bold"
                        style={{ backgroundColor: ball.color, color: ball.id === 8 ? "#000" : "#fff" }}
                        title={`Bila ${ballId}`}
                      >
                        {ball.stripe && (
                          <div className="absolute inset-0 flex items-center justify-center">
                            <div className="w-full h-2 bg-white/90" />
                          </div>
                        )}
                        <span className="relative z-10 drop-shadow-sm">{ballId}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Game Canvas */}
          <div className="relative bg-yellow-900 p-6 rounded-2xl shadow-2xl">
            <canvas
              ref={canvasRef}
              width={TABLE_WIDTH}
              height={TABLE_HEIGHT}
              className="cursor-crosshair"
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
            />

            {/* Active Power-Up Indicator */}
            {activePowerUp && (
              <div className="absolute top-4 right-4 px-4 py-2 bg-yellow-500 text-red-900 font-bold rounded-lg animate-pulse">
                {activePowerUp.type === "power_strike" && "⚡ SUPER MOC"}
                {activePowerUp.type === "ghost_ball" && "👻 DUCH AKTYWNY"}
              </div>
            )}
          </div>

          {/* Inventory - Below Table */}
          <div className="flex items-center justify-center gap-2 mt-4">
            <div className="text-white font-bold text-sm bg-slate-900/80 px-3 py-2 rounded">
              Ekwipunek
            </div>
            {[0, 1, 2].map(index => (
              <div
                key={index}
                onClick={() => usePowerUp(index)}
                className={`w-16 h-16 rounded-lg border-4 flex items-center justify-center cursor-pointer transition-all ${
                  currentInventory[index]
                    ? `${getPowerUpColor(currentInventory[index])} border-yellow-400 hover:scale-110 hover:shadow-lg`
                    : "bg-slate-800 border-slate-600"
                }`}
              >
                {currentInventory[index] && (
                  <div className="text-white">
                    {getPowerUpIcon(currentInventory[index])}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Game Over Modal */}
      {gameState === "gameover" && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 backdrop-blur-sm">
          <div className="bg-gradient-to-br from-slate-800 to-slate-900 p-10 rounded-3xl shadow-2xl border-4 border-red-500 max-w-md w-full mx-4">
            <div className="flex justify-center mb-6">
              <div className="w-24 h-24 bg-gradient-to-br from-yellow-400 to-orange-600 rounded-full flex items-center justify-center shadow-xl">
                <span className="text-5xl">🏆</span>
              </div>
            </div>

            <div className="text-center mb-8">
              <h2 className="text-4xl font-bold text-white mb-4">
                {winner === player1.nickname ? "Wygrałeś!" : player2.nickname === "Bot" ? "Przegrałeś!" : "Koniec Gry!"}
              </h2>
              <p className="text-xl text-yellow-300 font-semibold mb-2">
                Zwycięzca: {winner}
              </p>
              <p className="text-sm text-gray-300">
                {message}
              </p>
            </div>

            <div className="space-y-3">
              <button
                onClick={handleRestart}
                className="w-full flex items-center justify-center gap-3 px-6 py-4 bg-red-600 hover:bg-red-500 text-white text-lg font-bold rounded-xl transition-all hover:scale-105 shadow-lg"
              >
                <RotateCcw className="size-6" />
                <span>Zagraj ponownie</span>
              </button>
              
              <button
                onClick={() => navigate("/")}
                className="w-full flex items-center justify-center gap-3 px-6 py-4 bg-slate-700 hover:bg-slate-600 text-white text-lg font-bold rounded-xl transition-all hover:scale-105 shadow-lg"
              >
                <Home className="size-6" />
                <span>Powrót do menu</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

# Benchmarks

Measured with `emb-sim bench --sizes 100 500 1000 5000 --ticks 300 --warmup 50` (single World,
world area and food scaled with population so densities match the 500-organism default).

**Machine:** cloud development container, 4 vCPU x86_64, Python 3.13, NumPy 2.5.3.
A background headless experiment was running on another core during measurement.
Raw data: `engine-20261220.json`. **Not yet measured on the target Windows 11 / Ryzen 7 7435HS laptop** —
run the command above there and add the JSON here.

| initial organisms | mean population during run | ms / tick | ticks / s |
|---|---|---|---|
| 100 | 114 | 1.20 | 830 |
| 500 | 561 | 3.99 | 251 |
| 1,000 | 1097 | 6.55 | 153 |
| 5,000 | 5534 | 32.23 | 31 |

Interpretation: the default real-time rate (30 ticks/s) leaves large headroom up to ~1000
organisms; 5000 organisms run at about real time. A live research host with five universes of
~500 organisms measured ~15 ms/tick in total (Lab table). A headless 9-universe experiment
(A–E plus four withdrawal branches, 6000 ticks) took ~113 s per replicate.

Not yet benchmarked: frontend frame rate (the container renders WebGL via SwiftShader software
emulation, which is not representative), WebSocket throughput with many viewers, PostgreSQL.

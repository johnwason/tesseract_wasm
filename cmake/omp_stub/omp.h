/* Serial OpenMP stub for WebAssembly builds (no libomp). */
#ifndef TESSERACT_WASM_OMP_STUB_H
#define TESSERACT_WASM_OMP_STUB_H
#include <time.h>
#ifdef __cplusplus
extern "C" {
#endif
static inline int omp_get_thread_num(void) { return 0; }
static inline int omp_get_num_threads(void) { return 1; }
static inline int omp_get_max_threads(void) { return 1; }
static inline int omp_get_num_procs(void) { return 1; }
static inline void omp_set_num_threads(int n) { (void)n; }
static inline int omp_in_parallel(void) { return 0; }
static inline double omp_get_wtime(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return (double)t.tv_sec + 1e-9 * (double)t.tv_nsec; }
#ifdef __cplusplus
}
#endif
#endif

#define _GNU_SOURCE
#include <dlfcn.h>
#include <string.h>
#include <unistd.h>
#include <stdio.h>
#include <sys/mman.h>
#include <sys/syscall.h>
#include <sys/types.h>

/* Android/proot: mprotect(PROT_EXEC) on MAP_PRIVATE memfd mappings fails with EACCES,
   but MAP_SHARED works. SwiftShader Reactor maps ONE memfd (offset 0) privately for every
   JIT allocation; give each such mapping its own memfd and map it shared. */
static void *(*real_mmap)(void*, size_t, int, int, int, off_t);

static int is_jit_memfd(int fd) {
  char link[64], target[128];
  snprintf(link, sizeof link, "/proc/self/fd/%d", fd);
  ssize_t n = readlink(link, target, sizeof target - 1);
  if (n <= 0) return 0;
  target[n] = 0;
  return strncmp(target, "/memfd:swiftshader_jit", 22) == 0;
}

static void *do_mmap(void *addr, size_t len, int prot, int flags, int fd, off_t off) {
  if (!real_mmap) real_mmap = dlsym(RTLD_NEXT, "mmap");
  if (fd >= 0 && (flags & MAP_PRIVATE) && !(flags & MAP_ANONYMOUS) && is_jit_memfd(fd)) {
    int nfd = (int)syscall(SYS_memfd_create, "swiftshader_jit", 1 /*MFD_CLOEXEC*/);
    if (nfd >= 0 && ftruncate(nfd, (off_t)(len + off)) == 0) {
      void *p = real_mmap(addr, len, prot, (flags & ~MAP_PRIVATE) | MAP_SHARED, nfd, off);
      close(nfd);
      return p;
    }
    if (nfd >= 0) close(nfd);
  }
  return real_mmap(addr, len, prot, flags, fd, off);
}
void *mmap(void *a, size_t l, int p, int f, int fd, off_t o) { return do_mmap(a, l, p, f, fd, o); }
void *mmap64(void *a, size_t l, int p, int f, int fd, off_t o) { return do_mmap(a, l, p, f, fd, o); }

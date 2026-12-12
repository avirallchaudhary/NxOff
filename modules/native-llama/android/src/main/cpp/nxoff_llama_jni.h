#pragma once

#include <jni.h>

#ifdef __cplusplus
extern "C" {
#endif

JNIEXPORT jint JNICALL
Java_com_nxoff_nativellama_LlamaEngineBridge_nativeInit(
    JNIEnv *env,
    jobject thiz,
    jstring native_lib_dir
);

JNIEXPORT jstring JNICALL
Java_com_nxoff_nativellama_LlamaEngineBridge_nativeLoadModel(
    JNIEnv *env,
    jobject thiz,
    jstring model_path,
    jint n_ctx,
    jint n_threads,
    jboolean use_mmap
);

JNIEXPORT jstring JNICALL
Java_com_nxoff_nativellama_LlamaEngineBridge_nativeGenerate(
    JNIEnv *env,
    jobject thiz,
    jobjectArray roles,
    jobjectArray contents,
    jint max_tokens,
    jfloat temperature,
    jfloat top_p,
    jint top_k,
    jfloat repeat_penalty,
    jobjectArray stop_sequences,
    jboolean enable_thinking,
    jobject callback
);

JNIEXPORT void JNICALL
Java_com_nxoff_nativellama_LlamaEngineBridge_nativeRequestStop(
    JNIEnv *env,
    jobject thiz
);

JNIEXPORT void JNICALL
Java_com_nxoff_nativellama_LlamaEngineBridge_nativeUnloadModel(
    JNIEnv *env,
    jobject thiz
);

JNIEXPORT void JNICALL
Java_com_nxoff_nativellama_LlamaEngineBridge_nativeShutdown(
    JNIEnv *env,
    jobject thiz
);

JNIEXPORT jstring JNICALL
Java_com_nxoff_nativellama_LlamaEngineBridge_nativeSystemInfo(
    JNIEnv *env,
    jobject thiz
);

#ifdef __cplusplus
}
#endif

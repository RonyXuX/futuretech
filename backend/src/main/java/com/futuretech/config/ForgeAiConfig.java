package com.futuretech.config;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Configuration
@EnableConfigurationProperties(ForgeAiProperties.class)
public class ForgeAiConfig {
}
